'use client';

import { useState } from 'react';
import { Check, X, Loader2, ArrowDownRight, ArrowUpRight } from 'lucide-react';
import type { PropostaTransacao, Categoria, MetodoPagamento, OrigemReceita } from '@/types';
import DateField from '@/components/ui/DateField';
import { dataFaturaDe } from '@/lib/dateUtils';
import { useMostrarEmojis, rotuloCategoria } from '@/lib/emojis';

interface Props {
  proposta: PropostaTransacao;
  categorias: Categoria[];
  metodos: MetodoPagamento[];
  origens: OrigemReceita[];
  membros: readonly string[];
  salvando: boolean;
  onConfirm: (p: PropostaTransacao) => void;
  onCancel: () => void;
}

const labelSelect = 'text-[11px] font-semibold text-zinc-500 dark:text-[#888] uppercase tracking-wide';
const selectCls = 'w-full text-sm px-2.5 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#18181B] dark:text-white outline-none focus:border-primary/50';

export default function PropostaTransacaoCard({
  proposta, categorias, metodos, origens, membros, salvando, onConfirm, onCancel,
}: Props) {
  const [p, setP] = useState<PropostaTransacao>(proposta);
  const mostrarEmojis = useMostrarEmojis();
  const ehDespesa = p.tipo === 'despesa';
  const metodoSel = metodos.find(m => m.id === p.metodo_pagamento_id);
  const ehCartao = metodoSel?.tipo === 'cartao_credito';

  function set<K extends keyof PropostaTransacao>(k: K, v: PropostaTransacao[K]) {
    // Trocar data ou método invalida a correção manual do mês: o palpite volta a valer.
    const invalida = k === 'data' || k === 'metodo_pagamento_id';
    setP(prev => ({ ...prev, [k]: v, ...(invalida && { mes_fatura: null }) }));
  }

  const faltando =
    !p.criado_por ||
    (ehDespesa && (!p.categoria_id || !p.metodo_pagamento_id)) ||
    (!ehDespesa && !p.origem_receita_id);

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1F2123] overflow-hidden">
      {/* Cabeçalho */}
      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-zinc-100 dark:border-white/5">
        <span className={`flex items-center justify-center w-8 h-8 rounded-lg ${ehDespesa ? 'bg-rose-500/10 text-rose-500' : 'bg-emerald-500/10 text-emerald-500'}`}>
          {ehDespesa ? <ArrowDownRight size={16} /> : <ArrowUpRight size={16} />}
        </span>
        <div className="flex-1 min-w-0">
          <input
            value={p.descricao}
            onChange={e => set('descricao', e.target.value)}
            className="w-full bg-transparent text-sm font-semibold text-zinc-900 dark:text-white outline-none"
          />
          <p className="text-[11px] text-zinc-400">{ehDespesa ? 'Despesa' : 'Receita'}</p>
        </div>
      </div>

      {/* Corpo */}
      <div className="p-4 grid grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className={labelSelect}>Valor (R$)</span>
          <input
            type="number" step="0.01" min="0" inputMode="decimal"
            value={p.valor}
            onChange={e => set('valor', Math.abs(parseFloat(e.target.value) || 0))}
            className={selectCls}
          />
        </label>
        <label className="space-y-1">
          <span className={labelSelect}>Data</span>
          <DateField value={p.data} onChange={v => set('data', v)} className={selectCls} />
        </label>

        {ehDespesa ? (
          <>
            <label className="space-y-1">
              <span className={labelSelect}>Categoria {!p.categoria_id && <span className="text-amber-500">•</span>}</span>
              <select value={p.categoria_id ?? ''} onChange={e => set('categoria_id', e.target.value || null)} className={selectCls}>
                <option value="">Selecione…</option>
                {categorias.map(c => <option key={c.id} value={c.id}>{rotuloCategoria(c, mostrarEmojis)}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className={labelSelect}>Pagamento {!p.metodo_pagamento_id && <span className="text-amber-500">•</span>}</span>
              <select value={p.metodo_pagamento_id ?? ''} onChange={e => set('metodo_pagamento_id', e.target.value || null)} className={selectCls}>
                <option value="">Selecione…</option>
                {metodos.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
            </label>
          </>
        ) : (
          <>
          <label className="space-y-1">
            <span className={labelSelect}>Banco</span>
            <select value={p.metodo_pagamento_id ?? ''} onChange={e => set('metodo_pagamento_id', e.target.value || null)} className={selectCls}>
              <option value="">Selecione…</option>
              {metodos.filter(m => m.tipo === 'a_vista').map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span className={labelSelect}>Origem {!p.origem_receita_id && <span className="text-amber-500">•</span>}</span>
            <select value={p.origem_receita_id ?? ''} onChange={e => set('origem_receita_id', e.target.value || null)} className={selectCls}>
              <option value="">Selecione…</option>
              {origens.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
            </select>
          </label>
          </>
        )}

        {ehCartao && (
          <label className="space-y-1">
            <span className={labelSelect}>Fatura de</span>
            <DateField
              mode="month"
              value={dataFaturaDe(p.data, metodoSel, p.mes_fatura).slice(0, 7)}
              onChange={v => set('mes_fatura', v)}
              className={selectCls}
            />
          </label>
        )}

        {ehCartao && (
          <label className="space-y-1">
            <span className={labelSelect}>Parcelas</span>
            <input
              type="number" min="1" max="60"
              value={p.parcelas}
              onChange={e => set('parcelas', Math.max(1, Math.min(parseInt(e.target.value) || 1, 60)))}
              className={selectCls}
            />
          </label>
        )}

        {/* Membro responsável */}
        <div className="space-y-1 col-span-2">
          <span className={labelSelect}>Quem {!p.criado_por && <span className="text-amber-500">•</span>}</span>
          <div className="flex gap-2">
            {membros.map(m => (
              <button
                key={m}
                type="button"
                onClick={() => set('criado_por', m)}
                className={`px-3 py-1.5 rounded-xl text-sm border transition-colors ${
                  p.criado_por === m
                    ? 'border-primary bg-primary/10 text-zinc-900 dark:text-white font-medium'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-[#888] hover:border-primary/40'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Ações */}
      <div className="flex gap-2 px-4 py-3 border-t border-zinc-100 dark:border-white/5">
        <button
          onClick={() => onConfirm(p)}
          disabled={faltando || salvando}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-sm font-semibold text-[#131316] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          style={{ background: 'rgb(var(--cor-primaria))' }}
        >
          {salvando ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          Confirmar
        </button>
        <button
          onClick={onCancel}
          disabled={salvando}
          className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium text-zinc-500 dark:text-[#888] border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
        >
          <X size={14} /> Cancelar
        </button>
      </div>
      {faltando && (
        <p className="px-4 pb-3 -mt-1 text-[11px] text-amber-600 dark:text-amber-500">
          Preencha os campos marcados com • para confirmar.
        </p>
      )}
    </div>
  );
}
