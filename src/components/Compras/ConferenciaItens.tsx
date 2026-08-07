'use client';

import { Trash2 } from 'lucide-react';
import { formatarMoeda } from '@/lib/dateUtils';
import type { ComprasProduto } from '@/types';
import SeletorProduto from './SeletorProduto';

/** Linha de item em conferência, editável antes de gravar. */
export interface ItemConferencia {
  nome_cupom: string;
  valor: number;
  quantidade?: number | null;
  produto_id: string | null;   // produto existente escolhido/sugerido
  novoProdutoNome: string;     // ou nome de produto novo (quando produto_id vazio)
  /** Modo "produto novo". Explícito para o campo de nome não sumir quando apagado. */
  novo?: boolean;
  confianca: 'alta' | 'media' | 'baixa';
}

interface Props {
  itens: ItemConferencia[];
  produtos: ComprasProduto[];
  onChange: (itens: ItemConferencia[]) => void;
}

export default function ConferenciaItens({ itens, produtos, onChange }: Props) {
  function atualizar(i: number, patch: Partial<ItemConferencia>) {
    onChange(itens.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
  }

  function remover(i: number) {
    onChange(itens.filter((_, idx) => idx !== i));
  }

  return (
    <div className="space-y-2">
      {itens.map((it, i) => {
        const naoIdentificado = !it.produto_id && !(it.novo && it.novoProdutoNome.trim());
        return (
          <div
            key={i}
            className={`rounded-2xl border px-3 py-2.5 ${
              naoIdentificado
                ? 'border-amber-300/60 dark:border-amber-400/30 bg-amber-50/50 dark:bg-amber-400/5'
                : 'border-zinc-100 dark:border-white/5 bg-zinc-50 dark:bg-white/[0.03]'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-zinc-700 dark:text-[#B8B8B8] truncate">{it.nome_cupom}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="number"
                  step="0.01"
                  value={it.valor}
                  onChange={(e) => atualizar(i, { valor: parseFloat(e.target.value) || 0 })}
                  className="input w-24 py-1 text-right tabular-nums"
                />
                <button
                  onClick={() => remover(i)}
                  title="Remover item"
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>

            {/* Escolher produto existente ou adicionar novo */}
            <div className="mt-2 space-y-2">
              <SeletorProduto
                produtos={produtos}
                produtoId={it.produto_id}
                novo={!!it.novo}
                onProduto={(id) => atualizar(i, { produto_id: id, novo: false, novoProdutoNome: '' })}
                onNovo={(nome) =>
                  atualizar(i, {
                    produto_id: null,
                    novo: true,
                    novoProdutoNome: nome || it.nome_cupom,
                  })
                }
              />
              {it.novo && (
                <input
                  value={it.novoProdutoNome}
                  onChange={(e) => atualizar(i, { novoProdutoNome: e.target.value })}
                  placeholder="Nome do novo produto"
                  className="input w-full py-1.5 text-sm"
                />
              )}
            </div>
          </div>
        );
      })}

      {itens.length > 0 && (
        <div className="flex justify-between items-center pt-2 text-sm">
          <span className="text-zinc-500 dark:text-[#888]">Total</span>
          <span className="font-display font-bold text-zinc-900 dark:text-white tabular-nums">
            {formatarMoeda(itens.reduce((s, it) => s + (it.valor || 0), 0))}
          </span>
        </div>
      )}
    </div>
  );
}
