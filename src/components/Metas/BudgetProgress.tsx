import { AlertTriangle, CheckCircle2, XCircle, Pencil, Trash2, ChevronRight } from 'lucide-react';
import { formatarMoeda } from '@/lib/dateUtils';
import { useMostrarEmojis } from '@/lib/emojis';
import type { Categoria } from '@/types';

export interface GastoItem {
  descricao: string;
  valor: number;
}

interface Props {
  categorias: Categoria[];
  gastos: Record<string, number>;
  gastosAnterior?: Record<string, number>;
  /** Média mensal real dos 3 meses completos anteriores, por categoria. */
  mediaReal?: Record<string, number>;
  itens?: Record<string, GastoItem[]>;
  onEditar?: (cat: Categoria) => void;
  onExcluir?: (cat: Categoria) => void;
}

export default function BudgetProgress({ categorias, gastos, gastosAnterior, mediaReal, itens, onEditar, onExcluir }: Props) {
  const mostrarEmojis = useMostrarEmojis();
  // Meta vale para qualquer categoria: gasto fixo também estoura (gasolina, farmácia…).
  const comMeta = categorias.filter(c => c.limite_orcamento > 0);

  if (!comMeta.length) {
    return (
      <div className="text-center py-16 text-zinc-500">
        <p className="text-4xl mb-3">🎯</p>
        <p>Nenhuma categoria com orçamento definido</p>
      </div>
    );
  }

  const sorted = [...comMeta].sort((a, b) => {
    const pctA = (gastos[a.id] ?? 0) / a.limite_orcamento;
    const pctB = (gastos[b.id] ?? 0) / b.limite_orcamento;
    return pctB - pctA;
  });

  const totalMeta = comMeta.reduce((s, c) => s + c.limite_orcamento, 0);
  const totalGasto = comMeta.reduce((s, c) => s + Math.abs(gastos[c.id] ?? 0), 0);
  const totalRestante = totalMeta - totalGasto;
  const totalAnterior = comMeta.reduce((s, c) => s + Math.abs(gastosAnterior?.[c.id] ?? 0), 0);

  return (
    <>
      {/* Resumo de todas as metas */}
      {/* No celular, três valores em R$ lado a lado não cabem: um embaixo do outro. */}
      <div className="card p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div>
          <p className="text-xs text-zinc-500 dark:text-[#888] uppercase tracking-wider">Orçamentos ({comMeta.length})</p>
          <p className="text-xl font-bold text-zinc-900 dark:text-white mt-1 tabular-nums">{formatarMoeda(totalMeta)}</p>
        </div>
        <div>
          <p className="text-xs text-zinc-500 dark:text-[#888] uppercase tracking-wider">Gasto</p>
          <p className="text-xl font-bold text-zinc-900 dark:text-white mt-1 tabular-nums">{formatarMoeda(totalGasto)}</p>
          {totalAnterior > 0 && (
            <p className="text-xs text-zinc-500 dark:text-[#888] mt-0.5 tabular-nums">
              mês anterior: {formatarMoeda(totalAnterior)}
            </p>
          )}
        </div>
        <div>
          <p className="text-xs text-zinc-500 dark:text-[#888] uppercase tracking-wider">
            {totalRestante < 0 ? 'Excedido' : 'Restante'}
          </p>
          <p className={`text-xl font-bold mt-1 tabular-nums ${totalRestante < 0 ? 'text-rose-500 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {formatarMoeda(Math.abs(totalRestante))}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {sorted.map(cat => {
        const gasto = Math.abs(gastos[cat.id] ?? 0);
        const meta = cat.limite_orcamento;
        const lista = itens?.[cat.id] ?? [];
        const anterior = Math.abs(gastosAnterior?.[cat.id] ?? 0);
        const media = Math.abs(mediaReal?.[cat.id] ?? 0);
        const pctReal = (gasto / meta) * 100;
        const pct = Math.min(pctReal, 100);

        const status: 'ok' | 'warning' | 'danger' =
          pctReal >= 100 ? 'danger' : pctReal >= 80 ? 'warning' : 'ok';

        const borderClass =
          status === 'danger' ? 'border-rose-500/30' :
          status === 'warning' ? 'border-amber-500/30' : 'border-zinc-200';

        const StatusIcon =
          status === 'danger' ? XCircle :
          status === 'warning' ? AlertTriangle : CheckCircle2;

        const iconClass =
          status === 'danger' ? 'text-rose-600' :
          status === 'warning' ? 'text-amber-600' : 'text-emerald-500/40';

        return (
          <div key={cat.id} className={`group card border ${borderClass} dark:border-white/[0.06] p-5 transition-all duration-200 hover:border-zinc-300 dark:hover:border-white/10`}>
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-white leading-tight">
                    {mostrarEmojis && cat.icone && <span className="mr-1.5">{cat.icone}</span>}
                    {cat.nome}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-[#B8B8B8] mt-0.5">Limite: {formatarMoeda(meta)}</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <div className="flex gap-0.5 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                  {onEditar && (
                    <button
                      onClick={() => onEditar(cat)}
                      className="p-2 lg:p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-white/5 text-zinc-400 dark:text-[#555] hover:text-zinc-700 dark:hover:text-white"
                      title="Editar orçamento"
                    >
                      <Pencil size={12} />
                    </button>
                  )}
                  {onExcluir && (
                    <button
                      onClick={() => onExcluir(cat)}
                      className="p-2 lg:p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-500/10 text-zinc-400 dark:text-[#555] hover:text-rose-600 dark:hover:text-rose-400"
                      title="Remover orçamento"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
                <StatusIcon size={15} className={`${iconClass} shrink-0`} />
              </div>
            </div>

            {/* Progress bar */}
            <div className="space-y-2">
              <div className="relative h-2 bg-zinc-200 dark:bg-white/10 rounded-full overflow-hidden">
                <div
                  className="absolute inset-y-0 left-0 rounded-full transition-all duration-700 ease-out"
                  style={{
                    width: `${pct}%`,
                    background: status === 'ok'
                      ? `linear-gradient(90deg, ${cat.cor_hex}, ${cat.cor_hex}cc)`
                      : status === 'warning'
                      ? 'linear-gradient(90deg, #f59e0b, #fbbf24)'
                      : 'linear-gradient(90deg, #f43f5e, #fb7185)',
                    boxShadow: status === 'ok'
                      ? `0 0 8px ${cat.cor_hex}60`
                      : status === 'warning'
                      ? '0 0 8px #f59e0b60'
                      : '0 0 8px #f43f5e60',
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className={
                  status === 'danger' ? 'text-rose-500 dark:text-rose-400 font-medium' :
                  status === 'warning' ? 'text-amber-600 dark:text-amber-400 font-medium' : 'text-zinc-600 dark:text-[#B8B8B8]'
                }>
                  {formatarMoeda(gasto)} gastos
                </span>
                <span className={`font-bold tabular-nums ${
                  status === 'danger' ? 'text-rose-500 dark:text-rose-400' :
                  status === 'warning' ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-500 dark:text-[#888]'
                }`}>
                  {pctReal.toFixed(0)}%
                </span>
              </div>

              {status === 'ok' && meta - gasto > 0 && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400">
                  Restam {formatarMoeda(meta - gasto)}
                </p>
              )}
              {status === 'danger' && (
                <p className="text-xs text-rose-600/80 font-medium">
                  Excedido em {formatarMoeda(gasto - meta)}
                </p>
              )}
              {status === 'warning' && (
                <p className="text-xs text-amber-600/80">
                  Atenção: {(100 - pctReal).toFixed(0)}% restante
                </p>
              )}

              {(anterior > 0 || gasto > 0) && (
                <p className="text-xs text-zinc-500 dark:text-[#888] tabular-nums">
                  Mês anterior: {formatarMoeda(anterior)}
                  {/* Sem base no mês anterior não há variação a calcular. */}
                  {anterior > 0 && (
                    <span className={`ml-1 ${
                      gasto > anterior ? 'text-rose-500 dark:text-rose-400' :
                      gasto < anterior ? 'text-emerald-600 dark:text-emerald-400' : ''
                    }`}>
                      ({gasto > anterior ? '+' : ''}{(((gasto - anterior) / anterior) * 100).toFixed(0)}%)
                    </span>
                  )}
                </p>
              )}

              {/* Meta muito abaixo do que a categoria custa de verdade: nasce estourada. */}
              {media > 0 && meta > 0 && media > meta * 1.2 && (
                <p className="text-xs text-amber-600 dark:text-amber-400 tabular-nums">
                  Média real dos últimos 3 meses: {formatarMoeda(media)} — o limite está{' '}
                  {(((media - meta) / media) * 100).toFixed(0)}% abaixo disso.
                </p>
              )}

              {lista.length > 0 && (
                <details className="group/det pt-1">
                  <summary className="flex items-center gap-1 cursor-pointer list-none text-xs text-zinc-500 dark:text-[#888] hover:text-zinc-700 dark:hover:text-white [&::-webkit-details-marker]:hidden">
                    <ChevronRight size={12} className="transition-transform group-open/det:rotate-90" />
                    {lista.length} lançamento{lista.length > 1 ? 's' : ''}
                  </summary>
                  <div className="mt-2 space-y-1 max-h-40 overflow-y-auto pr-1">
                    {lista.map((t, i) => (
                      <div key={i} className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="text-zinc-600 dark:text-zinc-300 truncate">{t.descricao}</span>
                        <span className="text-zinc-500 dark:text-[#888] tabular-nums shrink-0">
                          {formatarMoeda(Math.abs(t.valor))}
                        </span>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          </div>
        );
      })}
      </div>
    </>
  );
}
