'use client';

import { useMemo, useState } from 'react';
import { Plus, Check, Pencil, Trash2, History } from 'lucide-react';
import { formatarMoeda, formatarData } from '@/lib/dateUtils';
import type { ComprasProduto, UltimoValor } from '@/types';

interface Props {
  produtos: ComprasProduto[];
  ultimoValores: Record<string, UltimoValor>;
  onAdicionar: (nome: string) => Promise<void>;
  onToggle: (id: string, precisa: boolean) => void;
  onRenomear: (id: string, nome: string) => Promise<void>;
  onRemover: (id: string) => void;
  onVerHistorico: (produto: ComprasProduto) => void;
}

export default function ListaProdutos({
  produtos,
  ultimoValores,
  onAdicionar,
  onToggle,
  onRenomear,
  onRemover,
  onVerHistorico,
}: Props) {
  const [novo, setNovo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [editNome, setEditNome] = useState('');

  // "Precisa comprar" no topo, depois o resto — cada grupo por nome.
  const ordenados = useMemo(() => {
    return [...produtos].sort((a, b) => {
      if (a.precisa_comprar !== b.precisa_comprar) return a.precisa_comprar ? -1 : 1;
      return a.nome.localeCompare(b.nome);
    });
  }, [produtos]);

  const marcados = produtos.filter((p) => p.precisa_comprar).length;

  async function adicionar() {
    const nome = novo.trim();
    if (!nome || salvando) return;
    setSalvando(true);
    try {
      await onAdicionar(nome);
      setNovo('');
    } finally {
      setSalvando(false);
    }
  }

  async function confirmarEdicao(id: string) {
    const nome = editNome.trim();
    if (nome) await onRenomear(id, nome);
    setEditandoId(null);
  }

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-display font-semibold text-zinc-900 dark:text-white">
          Lista de compras
        </h2>
        <span className="text-xs text-zinc-500 dark:text-[#B8B8B8] bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/5 px-3 py-1 rounded-full font-semibold">
          {marcados} para comprar
        </span>
      </div>

      {/* Adicionar produto */}
      <div className="flex items-center gap-2 mb-4">
        <input
          value={novo}
          onChange={(e) => setNovo(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && adicionar()}
          placeholder="Adicionar produto..."
          className="input flex-1"
        />
        <button
          onClick={adicionar}
          disabled={salvando || !novo.trim()}
          className="btn-primary flex items-center gap-1 py-2.5 px-4 disabled:opacity-40"
        >
          <Plus size={16} />
        </button>
      </div>

      {produtos.length === 0 ? (
        <div className="text-center py-12 text-zinc-400 dark:text-[#555] text-sm">
          Nenhum produto na lista
        </div>
      ) : (
        <div className="space-y-1.5">
          {ordenados.map((p) => {
            const ultimo = ultimoValores[p.id];
            const editando = editandoId === p.id;
            return (
              <div
                key={p.id}
                className="flex items-center gap-3 rounded-2xl border border-zinc-100 dark:border-white/5 bg-zinc-50 dark:bg-white/[0.03] px-3 py-2.5"
              >
                {/* Checkbox: marcado = precisa comprar */}
                <button
                  onClick={() => onToggle(p.id, !p.precisa_comprar)}
                  aria-label={p.precisa_comprar ? 'Desmarcar' : 'Marcar para comprar'}
                  className={`shrink-0 w-6 h-6 rounded-lg border flex items-center justify-center transition-colors
                    ${p.precisa_comprar
                      ? 'bg-[#B5ED7A] border-[#B5ED7A] text-[#131316]'
                      : 'border-zinc-300 dark:border-white/15 text-transparent hover:border-[#B5ED7A]'
                    }`}
                >
                  <Check size={14} strokeWidth={3} />
                </button>

                {/* Nome (ou edição) */}
                {editando ? (
                  <input
                    autoFocus
                    value={editNome}
                    onChange={(e) => setEditNome(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') confirmarEdicao(p.id);
                      if (e.key === 'Escape') setEditandoId(null);
                    }}
                    onBlur={() => confirmarEdicao(p.id)}
                    className="input flex-1 py-1"
                  />
                ) : (
                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-sm truncate ${
                        p.precisa_comprar
                          ? 'font-semibold text-zinc-900 dark:text-white'
                          : 'text-zinc-600 dark:text-[#B8B8B8]'
                      }`}
                    >
                      {p.nome}
                    </p>
                    {ultimo ? (
                      <p className="text-[11px] text-zinc-400 dark:text-[#666] tabular-nums">
                        {formatarMoeda(ultimo.valor)} · {formatarData(ultimo.data)}
                        {/* Só destaca variação relevante — ruído de centavos não ajuda. */}
                        {ultimo.variacao !== undefined && Math.abs(ultimo.variacao) >= 5 && (
                          <span
                            title={`Preço por unidade: ${formatarMoeda(ultimo.anterior!)} na compra anterior`}
                            className={ultimo.variacao > 0
                              ? 'ml-1.5 text-rose-500 dark:text-rose-400'
                              : 'ml-1.5 text-emerald-600 dark:text-emerald-400'}>
                            {ultimo.variacao > 0 ? '▲' : '▼'}{Math.abs(ultimo.variacao).toFixed(0)}% un.
                          </span>
                        )}
                      </p>
                    ) : (
                      <p className="text-[11px] text-zinc-300 dark:text-[#444]">sem histórico</p>
                    )}
                  </div>
                )}

                {/* Ações */}
                {!editando && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      onClick={() => onVerHistorico(p)}
                      title="Histórico"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                    >
                      <History size={15} />
                    </button>
                    <button
                      onClick={() => {
                        setEditandoId(p.id);
                        setEditNome(p.nome);
                      }}
                      title="Renomear"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      onClick={() => onRemover(p.id)}
                      title="Remover da lista"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                    >
                      <Trash2 size={15} />
                    </button>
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
