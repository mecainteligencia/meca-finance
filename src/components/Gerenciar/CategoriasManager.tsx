'use client';

import { useState, useEffect, Fragment } from 'react';
import { Plus, Pencil, Trash2, Check, X, Loader2, Sparkles } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { apiFetch } from '@/lib/api-fetch';
import { formatarMoeda } from '@/lib/dateUtils';
import { useMostrarEmojis } from '@/lib/emojis';
import { PRIORIDADES, type Categoria, type TipoCusto, type Prioridade, type MetodoPagamento } from '@/types';
import { confirmar } from '@/components/ui/confirmar';

interface SugestaoPrioridade {
  prioridade: Prioridade;
  raciocinio: string;
}

interface SugestaoMeta {
  valor_sugerido: number;
  media_historico: number;
  raciocinio: string;
}

interface FormState {
  nome: string;
  tipo_custo: TipoCusto;
  prioridade: Prioridade;
  icone: string;
  cor_hex: string;
  limite_orcamento: string;
  valor_previsto: string;
  metodo_pagamento_id: string;
}

// Ícone nasce vazio: quem quiser emoji escolhe. Um padrão automático faria toda
// categoria nova exibir o mesmo símbolo, que é ruído em vez de informação.
const vazio: FormState = { nome: '', tipo_custo: 'variavel', prioridade: 'importante', icone: '', cor_hex: '#6366f1', limite_orcamento: '', valor_previsto: '', metodo_pagamento_id: '' };

const EMOJIS = ['🍽️','🛒','🚗','⛽','🏠','🏥','🎯','📚','👕','📱','🐾','🍕','💵','💰','📦','✈️','🎁','💊','☕','🎬','💡','📶','🏋️','💅'];
const CORES = ['#f59e0b','#3b82f6','#f97316','#8b5cf6','#ef4444','#10b981','#6366f1','#ec4899','#14b8a6','#a78bfa','#34d399','#fb923c','#22c55e','#4ade80','#94a3b8'];

interface Props { initialEditId?: string | null; }

export default function CategoriasManager({ initialEditId }: Props) {
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [metodos, setMetodos] = useState<MetodoPagamento[]>([]);
  const [usos, setUsos] = useState<Record<string, number>>({});
  const [carregando, setCarregando] = useState(true);
  const [editando, setEditando] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(vazio);
  const [salvando, setSalvando] = useState(false);
  const [sugestaoP, setSugestaoP] = useState<SugestaoPrioridade | null>(null);
  const [buscandoP, setBuscandoP] = useState(false);
  const [sugestaoMeta, setSugestaoMeta] = useState<SugestaoMeta | null>(null);
  const [buscandoMeta, setBuscandoMeta] = useState(false);
  const mostrarEmojis = useMostrarEmojis();

  useEffect(() => { carregar(); }, []);

  async function carregar() {
    setCarregando(true);
    const [{ data: cats }, { data: trans }, { data: mets }] = await Promise.all([
      supabase.from('categorias').select('*').order('tipo_custo').order('nome'),
      supabase.from('transacoes').select('categoria_id'),
      supabase.from('metodos_pagamento').select('*').order('tipo').order('nome'),
    ]);
    const lista = (cats ?? []) as Categoria[];
    setCategorias(lista);
    setMetodos((mets ?? []) as MetodoPagamento[]);
    const contagem: Record<string, number> = {};
    for (const t of trans ?? []) {
      if (t.categoria_id) contagem[t.categoria_id] = (contagem[t.categoria_id] ?? 0) + 1;
    }
    setUsos(contagem);
    setCarregando(false);

    // Auto-abre edição se vier da Visão Anual
    if (initialEditId) {
      const cat = lista.find(c => c.id === initialEditId);
      if (cat) abrirEdicao(cat);
    }
  }

  function abrirNovo() { setForm(vazio); setEditando('novo'); }
  function abrirEdicao(c: Categoria) {
    setForm({
      nome: c.nome,
      tipo_custo: c.tipo_custo,
      prioridade: c.prioridade || 'importante',
      icone: c.icone || '',
      cor_hex: c.cor_hex || '#6366f1',
      limite_orcamento: c.limite_orcamento ? c.limite_orcamento.toString() : '',
      valor_previsto: c.valor_previsto ? c.valor_previsto.toString() : '',
      metodo_pagamento_id: c.metodo_pagamento_id ?? '',
    });
    setEditando(c.id);
  }
  function cancelar() { setEditando(null); setForm(vazio); setSugestaoP(null); setSugestaoMeta(null); }

  async function buscarSugestaoPrioridade() {
    if (!form.nome.trim() || editando !== 'novo') return;
    setBuscandoP(true);
    setSugestaoP(null);
    try {
      const res = await apiFetch('/api/suggest-prioridade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: form.nome.trim(), tipo_custo: form.tipo_custo }),
      });
      if (res.ok) setSugestaoP(await res.json());
    } catch { /* silencioso */ }
    setBuscandoP(false);
  }

  async function buscarSugestaoMeta() {
    if (!editando || editando === 'novo') return;
    setBuscandoMeta(true);
    setSugestaoMeta(null);
    try {
      const res = await apiFetch('/api/suggest-meta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ categoria_id: editando, nome: form.nome }),
      });
      if (res.ok) setSugestaoMeta(await res.json());
    } catch { /* silencioso */ }
    setBuscandoMeta(false);
  }

  async function salvar() {
    if (!form.nome.trim()) return;
    setSalvando(true);
    const payload = {
      nome: form.nome.trim(),
      tipo_custo: form.tipo_custo,
      prioridade: form.prioridade,
      icone: form.icone.trim(),
      cor_hex: form.cor_hex,
      limite_orcamento: form.limite_orcamento ? parseFloat(form.limite_orcamento.replace(',', '.')) : 0,
      valor_previsto: form.valor_previsto ? parseFloat(form.valor_previsto.replace(',', '.')) : 0,
      metodo_pagamento_id: form.metodo_pagamento_id || null,
    };
    if (editando === 'novo') await supabase.from('categorias').insert(payload);
    else if (editando) await supabase.from('categorias').update(payload).eq('id', editando);
    setSalvando(false);
    cancelar();
    carregar();
  }

  async function excluir(c: Categoria) {
    const uso = usos[c.id] ?? 0;
    const aviso = uso > 0
      ? `"${c.nome}" tem ${uso} transação(ões). Elas NÃO serão apagadas, mas ficarão sem categoria. Continuar?`
      : `Excluir a categoria "${c.nome}"?`;
    if (!await confirmar(aviso)) return;
    await supabase.from('categorias').delete().eq('id', c.id);
    carregar();
  }

  // Funções de render, não componentes: declarados aqui dentro, um componente
  // teria identidade nova a cada tecla digitada e o React remontaria o formulário,
  // fazendo o input perder o foco depois de cada dígito.
  function renderForm() {
    return (
      <div className="col-span-full card p-4 border border-[#B5ED7A]/20 dark:bg-[#B5ED7A]/5 space-y-4">
        <div className="flex gap-3">
          <div className="flex-1">
            <label className="label">Nome</label>
            <input className="input" value={form.nome} autoFocus
              onChange={e => setForm(f => ({ ...f, nome: e.target.value }))}
              onBlur={buscarSugestaoPrioridade}
              placeholder="Ex: Farmácia, Streaming..." />
          </div>
          <div className="w-44">
            <label className="label">Classificação</label>
            <select className="input" value={form.tipo_custo}
              onChange={e => setForm(f => ({ ...f, tipo_custo: e.target.value as TipoCusto }))}>
              <option value="fixo">Fixo</option>
              <option value="variavel">Variável</option>
            </select>
          </div>
        </div>

        {/* Prioridade */}
        <div>
          <label className="label">Prioridade</label>
          <div className="flex gap-2">
            {PRIORIDADES.map(p => (
              <button key={p.id} type="button" onClick={() => setForm(f => ({ ...f, prioridade: p.id }))}
                className={`flex-1 py-2 rounded-xl text-sm font-medium border transition-all ${
                  form.prioridade === p.id ? 'border-transparent' : 'border-zinc-300 text-zinc-500 hover:text-zinc-700'
                }`}
                style={form.prioridade === p.id ? { backgroundColor: p.bg, color: p.cor, borderColor: `${p.cor}40` } : {}}>
                {p.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-zinc-400 mt-1">Ajuda a enxergar onde dá para cortar quando precisar economizar.</p>

          {/* Sugestão de prioridade por IA */}
          {buscandoP && (
            <div className="flex items-center gap-1.5 text-xs text-zinc-400 mt-1">
              <Loader2 size={11} className="animate-spin" /> IA analisando...
            </div>
          )}
          {sugestaoP && !buscandoP && (
            <div className="flex items-center justify-between mt-1.5 px-3 py-2 rounded-xl bg-[#B5ED7A]/5 border border-[#B5ED7A]/20 text-xs dark:text-[#B8B8B8]">
              <div className="flex items-center gap-1.5 text-[#B5ED7A]">
                <Sparkles size={11} />
                <span><b>IA sugere:</b> {PRIORIDADES.find(p => p.id === sugestaoP.prioridade)?.label} — {sugestaoP.raciocinio}</span>
              </div>
              <button type="button" onClick={() => { setForm(f => ({ ...f, prioridade: sugestaoP.prioridade })); setSugestaoP(null); }}
                className="ml-2 shrink-0 text-[#B5ED7A] font-semibold hover:text-[#c5f58a] underline">
                Usar
              </button>
            </div>
          )}
        </div>

        {/* Ícone — sempre editável: o toggle de Personalização decide se ele
            aparece na interface, não se ele pode ser escolhido ou limpo. */}
        <div>
          <label className="label">Ícone</label>
          {!mostrarEmojis && (
            <p className="text-xs text-zinc-400 mb-2">
              Os emojis estão ocultos na interface (Configurações &gt; Personalização). O ícone continua salvo aqui.
            </p>
          )}
          <div className="flex items-center gap-2 mb-2">
            <span className="text-2xl w-10 h-10 flex items-center justify-center rounded-xl border border-zinc-300" style={{ backgroundColor: `${form.cor_hex}20` }}>
              {form.icone}
            </span>
            <input className="input flex-1" value={form.icone} maxLength={4}
              onChange={e => setForm(f => ({ ...f, icone: e.target.value }))} placeholder="Opcional — cole um emoji ou escolha abaixo" />
          </div>
          <div className="flex flex-wrap gap-1">
            <button type="button" onClick={() => setForm(f => ({ ...f, icone: '' }))}
              className={`h-8 px-2 rounded-lg text-xs text-zinc-500 dark:text-[#888] hover:bg-zinc-300 dark:hover:bg-white/10 ${!form.icone ? 'bg-zinc-300 dark:bg-white/10 ring-1 ring-[#B5ED7A]' : ''}`}>
              Sem ícone
            </button>
            {EMOJIS.map(e => (
              <button key={e} type="button" onClick={() => setForm(f => ({ ...f, icone: e }))}
                className={`w-8 h-8 rounded-lg text-lg hover:bg-zinc-300 dark:hover:bg-white/10 ${form.icone === e ? 'bg-zinc-300 dark:bg-white/10 ring-1 ring-[#B5ED7A]' : ''}`}>
                {e}
              </button>
            ))}
          </div>
        </div>

        {/* Cor */}
        <div>
          <label className="label">Cor</label>
          <div className="flex flex-wrap gap-1.5">
            {CORES.map(c => (
              <button key={c} type="button" onClick={() => setForm(f => ({ ...f, cor_hex: c }))}
                className={`w-7 h-7 rounded-lg transition-transform ${form.cor_hex === c ? 'ring-2 ring-white scale-110' : ''}`}
                style={{ backgroundColor: c }} />
            ))}
            <input type="color" value={form.cor_hex}
              onChange={e => setForm(f => ({ ...f, cor_hex: e.target.value }))}
              className="w-7 h-7 rounded-lg bg-transparent cursor-pointer border border-zinc-300" />
          </div>
        </div>

        {/* Método de pagamento */}
        <div>
          <label className="label">Forma de pagamento</label>
          <select className="input" value={form.metodo_pagamento_id}
            onChange={e => setForm(f => ({ ...f, metodo_pagamento_id: e.target.value }))}>
            <option value="">— Não definido —</option>
            {metodos.filter(m => m.tipo === 'cartao_credito').length > 0 && (
              <optgroup label="Cartões de crédito">
                {metodos.filter(m => m.tipo === 'cartao_credito').map(m => (
                  <option key={m.id} value={m.id}>{m.nome}</option>
                ))}
              </optgroup>
            )}
            {metodos.filter(m => m.tipo === 'a_vista').length > 0 && (
              <optgroup label="À vista / Conta">
                {metodos.filter(m => m.tipo === 'a_vista').map(m => (
                  <option key={m.id} value={m.id}>{m.nome}</option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        {/* Valor previsto mensal */}
        <div>
          <label className="label">Valor previsto para o mês (opcional)</label>
          <input type="number" step="0.01" min="0" className="input" value={form.valor_previsto}
            onChange={e => setForm(f => ({ ...f, valor_previsto: e.target.value }))}
            placeholder="Ex: 1.800,00 — valor esperado de gasto no mês atual" />
          <p className="text-xs text-zinc-400 mt-1">Exibido na coluna &quot;Previsto&quot; ao lado do mês atual na Visão Anual.</p>
        </div>

        {/* Meta — só faz sentido para variáveis */}
        {form.tipo_custo === 'variavel' && (
          <div>
            <label className="label">Meta de gasto mensal (opcional)</label>
            <div className="flex gap-2">
              <input type="number" step="0.01" min="0" className="input flex-1" value={form.limite_orcamento}
                onChange={e => setForm(f => ({ ...f, limite_orcamento: e.target.value }))}
                placeholder="Ex: 800,00 — deixe vazio para não definir meta" />
              {editando && editando !== 'novo' && (
                <button type="button" onClick={buscarSugestaoMeta} disabled={buscandoMeta}
                  className="btn-ghost border border-zinc-300 flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap">
                  {buscandoMeta ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} className="text-[#B5ED7A]" />}
                  Sugerir valor
                </button>
              )}
            </div>
            <p className="text-xs text-zinc-400 mt-1">Você recebe um alerta ao atingir 80% e ao ultrapassar 100%.</p>

            {/* Sugestão de meta por IA */}
            {sugestaoMeta && !buscandoMeta && (
              <div className="mt-2 px-3 py-2.5 rounded-xl bg-[#B5ED7A]/5 border border-[#B5ED7A]/20 text-xs space-y-1">
                <div className="flex items-center gap-1.5 text-[#B5ED7A] font-medium">
                  <Sparkles size={11} />
                  Sugestão da IA
                </div>
                <p className="text-zinc-600 dark:text-[#B8B8B8]">
                  Média dos últimos 3 meses: <b>{formatarMoeda(sugestaoMeta.media_historico)}</b>
                  {' · '}Sugestão de meta: <b className="text-[#B5ED7A]">{formatarMoeda(sugestaoMeta.valor_sugerido)}</b>
                </p>
                <p className="text-zinc-500 dark:text-[#888] italic">{sugestaoMeta.raciocinio}</p>
                <button type="button" onClick={() => { setForm(f => ({ ...f, limite_orcamento: sugestaoMeta.valor_sugerido.toFixed(2) })); setSugestaoMeta(null); }}
                  className="text-[#B5ED7A] font-semibold hover:text-[#c5f58a] underline mt-0.5">
                  Usar este valor
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex gap-2 justify-end pt-1">
          <button onClick={cancelar} className="btn-ghost flex items-center gap-1.5 border border-zinc-300 py-2">
            <X size={14} /> Cancelar
          </button>
          <button onClick={salvar} disabled={salvando || !form.nome.trim()} className="btn-primary flex items-center gap-1.5 py-2">
            {salvando ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Salvar
          </button>
        </div>
      </div>
    );
  }

  function renderItem(c: Categoria) {
    if (editando === c.id) return renderForm();
    const uso = usos[c.id] ?? 0;
    return (
      <div className="card p-4 flex items-center gap-3 group">
        <span className="w-3 h-10 rounded-full shrink-0" style={{ backgroundColor: c.cor_hex }} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium text-zinc-900 dark:text-white">
              {mostrarEmojis && c.icone && <span className="mr-1.5">{c.icone}</span>}
              {c.nome}
            </p>
            {(() => {
              const p = PRIORIDADES.find(x => x.id === c.prioridade);
              if (!p) return null;
              return (
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full"
                  style={{ backgroundColor: p.bg, color: p.cor }}>
                  {p.label}
                </span>
              );
            })()}
          </div>
          <p className="text-xs text-zinc-500 dark:text-[#B8B8B8]">
            {c.tipo_custo === 'fixo' ? 'Fixo' : 'Variável'}
            {c.tipo_custo === 'variavel' && c.limite_orcamento > 0 && ` · Meta ${formatarMoeda(c.limite_orcamento)}`}
            {c.metodo_pagamento_id && (() => {
              const m = metodos.find(x => x.id === c.metodo_pagamento_id);
              return m ? ` · ${m.nome}` : null;
            })()}
            {(c.valor_previsto ?? 0) > 0 && ` · Previsto ${formatarMoeda(c.valor_previsto!)}`}
            {uso > 0 && ` · ${uso} transação(ões)`}
          </p>
        </div>
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button onClick={() => abrirEdicao(c)} className="p-2 rounded-lg hover:bg-zinc-200 dark:hover:bg-white/5 text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white">
            <Pencil size={14} />
          </button>
          <button onClick={() => excluir(c)} className="p-2 rounded-lg hover:bg-rose-500/20 text-zinc-500 dark:text-[#888] hover:text-rose-600 dark:hover:text-rose-400">
            <Trash2 size={14} />
          </button>
        </div>
      </div>
    );
  }

  if (carregando) {
    return <div className="h-40 flex items-center justify-center"><div className="w-8 h-8 border-2 border-[#B5ED7A]/20 border-t-[#B5ED7A] rounded-full animate-spin" /></div>;
  }

  const fixas = categorias.filter(c => c.tipo_custo === 'fixo');
  const variaveis = categorias.filter(c => c.tipo_custo === 'variavel');

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-zinc-600">Categorias de gastos e suas metas</p>
        {editando !== 'novo' && (
          <button onClick={abrirNovo} className="btn-primary flex items-center gap-2 py-2">
            <Plus size={15} /> Adicionar
          </button>
        )}
      </div>

      {editando === 'novo' && renderForm()}

      {variaveis.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Variáveis ({variaveis.length})</p>
          <div className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
            {variaveis.map(c => <Fragment key={c.id}>{renderItem(c)}</Fragment>)}
          </div>
        </div>
      )}

      {fixas.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Fixas ({fixas.length})</p>
          <div className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
            {fixas.map(c => <Fragment key={c.id}>{renderItem(c)}</Fragment>)}
          </div>
        </div>
      )}
    </div>
  );
}
