'use client';

import { useState } from 'react';
import { Check, X, Loader2, Trash2, RotateCcw, Layers } from 'lucide-react';
import { formatarMoeda } from '@/lib/dateUtils';
import type { PropostaLote, ItemLote, MetodoPagamento } from '@/types';

interface Props {
  lote: PropostaLote;
  metodos: MetodoPagamento[];
  membros: readonly string[];
  salvando: boolean;
  onConfirm: (itens: ItemLote[], metodoId: string, criadoPor: string) => void;
  onCancel: () => void;
}

const labelSelect = 'text-[11px] font-semibold text-zinc-500 dark:text-[#888] uppercase tracking-wide';
const selectCls = 'w-full text-sm px-2.5 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#18181B] dark:text-white outline-none focus:border-primary/50';

export default function PropostaLoteCard({ lote, metodos, membros, salvando, onConfirm, onCancel }: Props) {
  const [itens, setItens] = useState<ItemLote[]>(lote.itens);
  const [metodoId, setMetodoId] = useState('');
  const [criadoPor, setCriadoPor] = useState('');

  const ativos = itens.filter(i => !i.removido);
  const total = ativos.reduce((s, i) => s + i.valor, 0);
  const faltando = !metodoId || !criadoPor || ativos.length === 0;

  function toggleRemovido(idx: number) {
    setItens(prev => prev.map((it, i) => i === idx ? { ...it, removido: !it.removido } : it));
  }

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1F2123] overflow-hidden">
      {/* Cabeçalho */}
      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-zinc-100 dark:border-white/5">
        <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary/10 text-primary">
          <Layers size={16} />
        </span>
        <div className="flex-1">
          <p className="text-sm font-semibold text-zinc-900 dark:text-white">Extrato — {ativos.length} lançamento{ativos.length !== 1 ? 's' : ''}</p>
          <p className="text-[11px] text-zinc-400">Total: {formatarMoeda(total)}</p>
        </div>
      </div>

      {/* Seletores do lote */}
      <div className="p-4 grid grid-cols-2 gap-3 border-b border-zinc-100 dark:border-white/5">
        <label className="space-y-1">
          <span className={labelSelect}>Pagamento {!metodoId && <span className="text-amber-500">•</span>}</span>
          <select value={metodoId} onChange={e => setMetodoId(e.target.value)} className={selectCls}>
            <option value="">Selecione…</option>
            {metodos.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
        </label>
        <div className="space-y-1">
          <span className={labelSelect}>Quem {!criadoPor && <span className="text-amber-500">•</span>}</span>
          <div className="flex gap-2">
            {membros.map(m => (
              <button key={m} type="button" onClick={() => setCriadoPor(m)}
                className={`px-3 py-1.5 rounded-xl text-sm border transition-colors ${
                  criadoPor === m
                    ? 'border-primary bg-primary/10 text-zinc-900 dark:text-white font-medium'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-[#888] hover:border-primary/40'
                }`}>
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Lista de lançamentos */}
      <div className="max-h-64 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/5">
        {itens.map((it, idx) => (
          <div key={idx} className={`flex items-center gap-3 px-4 py-2.5 ${it.removido ? 'opacity-40' : ''}`}>
            <div className="flex-1 min-w-0">
              <p className={`text-sm text-zinc-900 dark:text-white truncate ${it.removido ? 'line-through' : ''}`}>{it.descricao}</p>
              <p className="text-[11px] text-zinc-400">{it.data.slice(8, 10)}/{it.data.slice(5, 7)}</p>
            </div>
            <span className={`text-sm font-semibold tabular-nums shrink-0 ${it.tipo === 'receita' ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-900 dark:text-white'}`}>
              {it.tipo === 'despesa' ? '-' : '+'}{formatarMoeda(it.valor)}
            </span>
            <button
              type="button"
              onClick={() => toggleRemovido(idx)}
              title={it.removido ? 'Restaurar' : 'Remover do lote'}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 shrink-0"
            >
              {it.removido ? <RotateCcw size={14} /> : <Trash2 size={14} />}
            </button>
          </div>
        ))}
      </div>

      {/* Ações */}
      <div className="flex gap-2 px-4 py-3 border-t border-zinc-100 dark:border-white/5">
        <button
          onClick={() => onConfirm(itens, metodoId, criadoPor)}
          disabled={faltando || salvando}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-sm font-semibold text-[#131316] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          style={{ background: 'rgb(var(--cor-primaria))' }}
        >
          {salvando ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          Importar {ativos.length > 0 ? ativos.length : ''}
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
          Escolha pagamento e quem (•) para importar.
        </p>
      )}
    </div>
  );
}
