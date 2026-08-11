'use client';

import { useState } from 'react';
import { X, Loader2, Check, Infinity as InfinityIcon } from 'lucide-react';
import Portal from '@/components/ui/Portal';
import { supabase } from '@/lib/supabase';
import { MESES_SEM_PRAZO, type MetodoPagamento, type OrigemReceita, type FiltroMes, type ReceitaRecorrente } from '@/types';
import { useMembros } from '@/lib/membros';

interface Props {
  open: boolean;
  onClose: () => void;
  metodos: MetodoPagamento[];
  origens: OrigemReceita[];
  filtroMes: FiltroMes;
  onSalvo: () => void;
  recorrenteEditar?: ReceitaRecorrente;
  // Pré-preenche uma recorrente NOVA a partir de uma entrada existente (não edita nada).
  sugestao?: Partial<ReceitaRecorrente>;
}

export default function RecorrenteModal({ open, onClose, metodos, origens, filtroMes, onSalvo, recorrenteEditar, sugestao }: Props) {
  const r = recorrenteEditar;
  const base = r ?? sugestao;
  const membros = useMembros();
  const [descricao, setDescricao] = useState(base?.descricao ?? '');
  const [valor, setValor] = useState(base?.valor != null ? String(base.valor) : '');
  const [dia, setDia] = useState(base?.dia_previsto != null ? String(base.dia_previsto) : '');
  const [metodoId, setMetodoId] = useState(base?.metodo_pagamento_id ?? '');
  const [origemId, setOrigemId] = useState(base?.origem_receita_id ?? '');
  // Vazio até escolher: a lista vem do banco depois da primeira renderização.
  const [criadoPor, setCriadoPor] = useState(base?.criado_por ?? '');
  const semPrazoInicial = r ? r.meses >= MESES_SEM_PRAZO : false;
  const [semPrazo, setSemPrazo] = useState(semPrazoInicial);
  const [meses, setMeses] = useState(r && !semPrazoInicial ? String(r.meses) : '12');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  if (!open) return null;

  const bancos = metodos.filter(m => m.tipo === 'a_vista');
  const inicioLabel = `${String(filtroMes.mes).padStart(2, '0')}/${filtroMes.ano}`;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    const v = parseFloat(valor.replace(',', '.'));
    const d = parseInt(dia);
    const m = semPrazo ? MESES_SEM_PRAZO : parseInt(meses);
    if (!descricao.trim() || !v || v <= 0 || !d || d < 1 || d > 31 || !metodoId || !m || m < 1) {
      setErro(semPrazo
        ? 'Preencha descrição, valor, dia (1–31) e banco.'
        : 'Preencha descrição, valor, dia (1–31), banco e quantidade de meses.');
      return;
    }

    setSalvando(true);
    const campos = {
      descricao: descricao.trim(),
      valor: v,
      dia_previsto: d,
      metodo_pagamento_id: metodoId,
      origem_receita_id: origemId || null,
      criado_por: criadoPor || membros[0],
      meses: Math.min(m, semPrazo ? MESES_SEM_PRAZO : 60),
    };

    const { error } = r
      ? await supabase.from('receitas_recorrentes').update(campos).eq('id', r.id)
      : await supabase.from('receitas_recorrentes').insert({
          ...campos,
          inicio: `${filtroMes.ano}-${String(filtroMes.mes).padStart(2, '0')}-01`,
        });

    setSalvando(false);
    if (error) {
      setErro('Erro ao salvar. Tente novamente.');
      return;
    }
    onSalvo();
    onClose();
  }

  return (
    <Portal>
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-4 sm:p-6">
      <div className="absolute inset-0 bg-zinc-900/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg bg-zinc-100 dark:bg-[#18181B] border border-zinc-200 dark:border-white/10 rounded-2xl shadow-2xl animate-slide-up max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-zinc-200 dark:border-white/5">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
              {r ? 'Editar Receita Recorrente' : 'Nova Receita Recorrente'}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-[#888] mt-0.5">
              O valor fica previsto nos próximos meses e você confirma quando receber.
            </p>
          </div>
          <button onClick={onClose} className="btn-ghost p-2 rounded-xl">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={salvar} className="p-5 space-y-4">
          <div>
            <label className="label">Descrição</label>
            <input
              type="text"
              className="input"
              placeholder="Ex: Salário, Aluguel recebido..."
              value={descricao}
              onChange={e => setDescricao(e.target.value)}
              autoFocus
            />
          </div>

          <div className="flex gap-3">
            <div className="flex-1">
              <label className="label">Valor (R$)</label>
              <input
                type="text"
                inputMode="decimal"
                className="input"
                placeholder="0,00"
                value={valor}
                onChange={e => setValor(e.target.value)}
              />
            </div>
            <div className="w-32">
              <label className="label">Dia previsto</label>
              <input
                type="number"
                min={1}
                max={31}
                className="input"
                placeholder="Ex: 5"
                value={dia}
                onChange={e => setDia(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="label">Banco de recebimento</label>
            <select className="input" value={metodoId} onChange={e => setMetodoId(e.target.value)}>
              <option value="">Selecionar...</option>
              {bancos.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
          </div>

          <div className="flex gap-3">
            <div className="flex-1">
              <label className="label">Origem (opcional)</label>
              <select className="input" value={origemId} onChange={e => setOrigemId(e.target.value)}>
                <option value="">Selecionar...</option>
                {origens.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
              </select>
            </div>
            <div className="w-36">
              <label className="label">Quem recebe</label>
              <select className="input" value={criadoPor || membros[0]} onChange={e => setCriadoPor(e.target.value)}>
                {membros.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setSemPrazo(v => !v)}
              className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-colors ${
                semPrazo
                  ? 'border-[#B5ED7A]/40 bg-[#B5ED7A]/10'
                  : 'border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20'
              }`}
            >
              <span className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                semPrazo ? 'bg-[#B5ED7A] border-[#B5ED7A] text-[#131316]' : 'border-zinc-300 dark:border-white/20 text-transparent'
              }`}>
                <Check size={13} strokeWidth={3} />
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-medium text-zinc-900 dark:text-white">
                  <InfinityIcon size={14} className="text-zinc-400 dark:text-[#888]" />
                  Sem prazo definido
                </span>
                <span className="block text-xs text-zinc-500 dark:text-[#888] mt-0.5">
                  Continua prevista todo mês até você excluir a recorrente.
                </span>
              </span>
            </button>

            {!semPrazo && (
              <div>
                <label className="label">Receber por quantos meses?</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  className="input w-32"
                  value={meses}
                  onChange={e => setMeses(e.target.value)}
                />
                <p className="text-xs text-zinc-400 dark:text-[#666] mt-1">
                  {r
                    ? `Contados a partir de ${r.inicio.slice(5, 7)}/${r.inicio.slice(0, 4)} (início original).`
                    : `Contados a partir de ${inicioLabel} (mês selecionado).`}
                </p>
              </div>
            )}
          </div>

          {erro && <p className="text-sm text-rose-500">{erro}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-ghost px-4 py-2 rounded-xl border border-zinc-300 dark:border-white/10 text-sm">
              Cancelar
            </button>
            <button type="submit" disabled={salvando} className="btn-primary px-5 py-2 rounded-xl text-sm flex items-center gap-2">
              {salvando && <Loader2 size={14} className="animate-spin" />}
              {r ? 'Salvar alterações' : 'Criar recorrente'}
            </button>
          </div>
        </form>
      </div>
    </div>
    </Portal>
  );
}
