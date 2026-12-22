'use client';

import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Check, X, Loader2, PiggyBank, Landmark, PartyPopper } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatarMoeda } from '@/lib/dateUtils';
import { buscarSaldosContas } from '@/lib/saldo-contas';
import { confirmar, falhou } from '@/components/ui/confirmar';

interface Objetivo {
  id: string;
  nome: string;
  valor_alvo: number;
  prazo: string | null;
  metodo_pagamento_id: string | null;
  objetivos_aportes: { valor: number }[];
}

interface Conta { id: string; nome: string }

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mesAno = (iso: string) => `${MESES[Number(iso.slice(5, 7)) - 1]}/${iso.slice(0, 4)}`;

/** Meses até o fim do prazo, contando o mês atual (prazo em dez e hoje em dez = 1). */
function mesesAte(prazo: string): number {
  const hoje = new Date();
  return (Number(prazo.slice(0, 4)) - hoje.getFullYear()) * 12 + (Number(prazo.slice(5, 7)) - 1 - hoje.getMonth()) + 1;
}

const vazio = { nome: '', valor: '', prazo: '', conta: '' };

export default function ObjetivosPage() {
  const [objetivos, setObjetivos] = useState<Objetivo[]>([]);
  const [contas, setContas] = useState<Conta[]>([]);
  const [saldos, setSaldos] = useState<Record<string, number>>({});
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  const [editando, setEditando] = useState<string | null>(null); // id ou 'novo'
  const [form, setForm] = useState(vazio);
  const [salvando, setSalvando] = useState(false);
  // Guardar/retirar à mão: id do objetivo + sinal
  const [aporte, setAporte] = useState<{ id: string; sinal: 1 | -1; valor: string } | null>(null);

  async function carregar() {
    const [obj, cts, sds] = await Promise.all([
      supabase.from('objetivos').select('id, nome, valor_alvo, prazo, metodo_pagamento_id, objetivos_aportes(valor)').order('created_at'),
      supabase.from('metodos_pagamento').select('id, nome').eq('tipo', 'a_vista').order('nome'),
      buscarSaldosContas(),
    ]);
    if (obj.error) setErro('Não foi possível carregar. Se o app acabou de ser atualizado, rode o schema.sql novo no Supabase.');
    setObjetivos((obj.data ?? []) as Objetivo[]);
    setContas(cts.data ?? []);
    setSaldos(Object.fromEntries(sds.filter(s => s.saldoBancoEm).map(s => [s.id, s.hoje])));
    setCarregando(false);
  }

  useEffect(() => { carregar(); }, []);

  function abrir(o?: Objetivo) {
    setErro('');
    setEditando(o?.id ?? 'novo');
    setForm(o
      ? { nome: o.nome, valor: String(o.valor_alvo), prazo: o.prazo?.slice(0, 7) ?? '', conta: o.metodo_pagamento_id ?? '' }
      : vazio);
  }

  async function salvar() {
    const valor = Number(form.valor);
    if (!form.nome.trim() || !(valor > 0)) return setErro('Informe o nome e um valor maior que zero.');
    setSalvando(true);
    const linha = {
      nome: form.nome.trim(),
      valor_alvo: valor,
      prazo: form.prazo ? `${form.prazo}-01` : null,
      metodo_pagamento_id: form.conta || null,
    };
    const { error } = editando === 'novo'
      ? await supabase.from('objetivos').insert(linha)
      : await supabase.from('objetivos').update(linha).eq('id', editando!);
    setSalvando(false);
    if (error) return setErro('Não foi possível salvar. Tente de novo.');
    setEditando(null);
    await carregar();
  }

  async function excluir(o: Objetivo) {
    if (!await confirmar(`Excluir o objetivo "${o.nome}"? Os valores guardados registrados nele também saem.`)) return;
    await falhou(await supabase.from('objetivos').delete().eq('id', o.id), 'excluir');
    await carregar();
  }

  async function registrarAporte() {
    const valor = Number(aporte?.valor);
    if (!aporte || !(valor > 0)) return;
    setSalvando(true);
    const { error } = await supabase.from('objetivos_aportes').insert({ objetivo_id: aporte.id, valor: valor * aporte.sinal });
    setSalvando(false);
    if (error) return setErro('Não foi possível registrar. Tente de novo.');
    setAporte(null);
    await carregar();
  }

  const botaoIcone = 'p-2 rounded-lg text-zinc-400 dark:text-[#888] hover:bg-zinc-100 dark:hover:bg-white/5 hover:text-zinc-800 dark:hover:text-white transition-colors';

  return (
    <div className="flex flex-col gap-6 p-5 lg:p-8 max-w-5xl w-full mx-auto">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h1 className="text-2xl font-display font-bold text-zinc-900 dark:text-white">Objetivos</h1>
          <p className="text-sm text-zinc-600 dark:text-[#B8B8B8] mt-0.5">
            O que você está juntando dinheiro para conquistar. Quando o valor está guardado, pode gastar sem culpa.
          </p>
        </div>
        {editando !== 'novo' && (
          <button onClick={() => abrir()} className="btn-primary flex items-center gap-1.5 py-1.5 px-3.5 text-sm whitespace-nowrap">
            <Plus size={14} /> Novo objetivo
          </button>
        )}
      </div>

      {erro && <p className="text-sm text-rose-600 dark:text-rose-400">{erro}</p>}

      {editando && (
        <div className="card p-5 border border-primary/20 space-y-4 animate-slide-up">
          <p className="text-sm font-semibold text-zinc-700 dark:text-[#B8B8B8]">{editando === 'novo' ? 'Novo objetivo' : 'Editar objetivo'}</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <label className="label">Nome</label>
              <input className="input" placeholder="Viagem, reserva de emergência..." value={form.nome}
                onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} autoFocus />
            </div>
            <div>
              <label className="label">Quanto quer juntar (R$)</label>
              <input type="number" step="0.01" min="0" className="input" placeholder="0,00" value={form.valor}
                onChange={e => setForm(f => ({ ...f, valor: e.target.value }))} />
            </div>
            <div>
              <label className="label">Até quando (opcional)</label>
              <input type="month" className="input" value={form.prazo}
                onChange={e => setForm(f => ({ ...f, prazo: e.target.value }))} />
            </div>
          </div>
          <div>
            <label className="label">De onde vem o valor guardado</label>
            <select className="input" value={form.conta} onChange={e => setForm(f => ({ ...f, conta: e.target.value }))}>
              <option value="">Eu registro aqui cada valor que guardo</option>
              {contas.map(c => <option key={c.id} value={c.id}>Saldo da conta {c.nome}</option>)}
            </select>
            <p className="text-xs text-zinc-500 dark:text-[#888] mt-1">
              Com uma conta só para este objetivo, o valor guardado acompanha o saldo dela, atualizado a cada extrato OFX importado.
            </p>
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => setEditando(null)} className="btn-ghost flex items-center gap-1.5 border border-zinc-200 dark:border-white/10 py-2">
              <X size={14} /> Cancelar
            </button>
            <button onClick={salvar} disabled={salvando} className="btn-primary flex items-center gap-1.5 py-2">
              {salvando ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Salvar
            </button>
          </div>
        </div>
      )}

      {carregando ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[0, 1].map(i => <div key={i} className="h-40 bg-zinc-200 dark:bg-white/5 rounded-2xl animate-pulse" />)}
        </div>
      ) : !objetivos.length && !editando ? (
        <div className="card p-10 text-center space-y-3">
          <PiggyBank className="mx-auto h-10 w-10 text-primary" />
          <p className="text-zinc-700 dark:text-zinc-300">Nenhum objetivo ainda. Que tal começar por uma reserva de emergência?</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {objetivos.map(o => {
            const conta = contas.find(c => c.id === o.metodo_pagamento_id);
            const guardado = o.metodo_pagamento_id
              ? saldos[o.metodo_pagamento_id] ?? null
              : o.objetivos_aportes.reduce((s, a) => s + Number(a.valor), 0);
            const alvo = Number(o.valor_alvo);
            const falta = Math.max(0, alvo - (guardado ?? 0));
            const meses = o.prazo ? mesesAte(o.prazo) : null;
            const pct = Math.min(100, Math.max(0, ((guardado ?? 0) / alvo) * 100));
            return (
              <div key={o.id} className="card p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-zinc-900 dark:text-white truncate">{o.nome}</p>
                    <p className="text-xs text-zinc-500 dark:text-[#888] mt-0.5">
                      Alvo {formatarMoeda(alvo)}{o.prazo && ` · até ${mesAno(o.prazo)}`}
                    </p>
                  </div>
                  <div className="flex shrink-0">
                    <button onClick={() => abrir(o)} className={botaoIcone} title="Editar"><Pencil size={14} /></button>
                    <button onClick={() => excluir(o)} className={botaoIcone} title="Excluir"><Trash2 size={14} /></button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-2xl font-bold tabular-nums text-zinc-900 dark:text-white">
                      {guardado === null ? '—' : formatarMoeda(guardado)}
                    </span>
                    <span className="text-sm font-semibold tabular-nums text-zinc-500 dark:text-[#B8B8B8]">{pct.toFixed(0)}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-zinc-200 dark:bg-white/10 overflow-hidden">
                    <div className="h-full rounded-full bg-primary transition-all duration-700" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                {guardado !== null && falta === 0 ? (
                  <p className="flex items-center gap-2 text-sm font-medium text-emerald-600 dark:text-emerald-400">
                    <PartyPopper size={16} className="shrink-0" /> Garantido. Pode gastar sem culpa.
                  </p>
                ) : guardado === null ? (
                  <p className="text-sm text-zinc-600 dark:text-[#B8B8B8]">
                    Importe o extrato OFX de {conta?.nome ?? 'a conta'} para ver quanto já está guardado.
                  </p>
                ) : (
                  <p className="text-sm text-zinc-600 dark:text-[#B8B8B8]">
                    Faltam <strong className="text-zinc-900 dark:text-white">{formatarMoeda(falta)}</strong>
                    {meses !== null && (meses > 0
                      ? <> · guarde <strong className="text-zinc-900 dark:text-white">{formatarMoeda(falta / meses)}</strong> por mês</>
                      : <> · o prazo já passou</>)}
                  </p>
                )}

                {o.metodo_pagamento_id ? (
                  <p className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-[#888]">
                    <Landmark size={12} className="shrink-0" /> Pelo saldo da conta {conta?.nome ?? '(conta removida)'}
                  </p>
                ) : aporte?.id === o.id ? (
                  <div className="flex items-center gap-2">
                    <input type="number" step="0.01" min="0" className="input py-2" placeholder={aporte.sinal > 0 ? 'Quanto guardou (R$)' : 'Quanto retirou (R$)'} autoFocus
                      value={aporte.valor} onChange={e => setAporte({ ...aporte, valor: e.target.value })}
                      onKeyDown={e => e.key === 'Enter' && registrarAporte()} />
                    <button onClick={registrarAporte} disabled={salvando} className="btn-primary py-2 px-3 shrink-0" title="Confirmar">
                      {salvando ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                    </button>
                    <button onClick={() => setAporte(null)} className={botaoIcone} title="Cancelar"><X size={14} /></button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <button onClick={() => setAporte({ id: o.id, sinal: 1, valor: '' })} className="btn-primary flex-1 py-2 text-sm">Guardar</button>
                    <button onClick={() => setAporte({ id: o.id, sinal: -1, valor: '' })} className="btn-ghost flex-1 py-2 text-sm border border-zinc-200 dark:border-white/10">Retirar</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
