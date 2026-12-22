import { TrendingDown, BarChart2, CreditCard, TrendingUp, Minus } from 'lucide-react';
import { formatarMoeda } from '@/lib/dateUtils';
import type { ResumoDashboard } from '@/types';

interface Props {
  resumo: ResumoDashboard;
  resumoAnterior?: ResumoDashboard;
  loading?: boolean;
  compact?: boolean;
}

function Trend({ atual, anterior }: { atual: number; anterior?: number }) {
  if (anterior === undefined) return null;
  const diff = atual - anterior;
  const pct = anterior !== 0 ? ((diff / Math.abs(anterior)) * 100) : 0;
  if (Math.abs(pct) < 0.5) return (
    <span className="inline-flex items-center gap-0.5 text-xs text-zinc-500 dark:text-[#888]">
      <Minus size={10} /> 0%
    </span>
  );
  const up = diff > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${
      up ? 'text-primary' : 'text-rose-600 dark:text-rose-400'
    }`}>
      {up ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
      {Math.abs(pct).toFixed(0)}%
    </span>
  );
}

function Skeleton() {
  return <div className="h-7 w-28 bg-zinc-200 dark:bg-white/10 rounded-lg animate-pulse" />;
}

export default function SummaryCards({ resumo, resumoAnterior, loading, compact }: Props) {
  return (
    <div className={compact ? 'flex flex-col gap-3' : 'grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3 auto-rows-fr'}>

      {/* Gastos Fixos */}
      <div className="relative overflow-hidden
                      bg-white dark:bg-[#18181B]
                      border border-zinc-200/80 dark:border-white/5
                      rounded-2xl
                      hover:dark:border-blue-500/20 transition-all duration-300">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-blue-500/40 via-blue-400/15 to-transparent" />
        <div className="p-3.5 sm:p-5">
          <div className="flex items-center justify-between mb-2 sm:mb-3">
            <span className="text-xs dark:text-[#B8B8B8] text-zinc-500 font-semibold uppercase tracking-wider">Gastos Fixos</span>
            <span className="p-2 rounded-xl dark:bg-blue-500/10 bg-blue-50 shrink-0">
              <TrendingDown size={14} className="text-blue-500 dark:text-blue-400" />
            </span>
          </div>
          {loading ? <Skeleton /> : (
            <>
              <p className="text-base sm:text-2xl font-display font-bold tabular-nums data-num text-zinc-900 dark:text-white">
                {formatarMoeda(resumo.totalFixos)}
              </p>
              <div className="mt-1.5 flex items-center gap-1.5">
                <Trend atual={resumo.totalFixos} anterior={resumoAnterior?.totalFixos} />
                {resumoAnterior !== undefined && <span className="text-xs dark:text-[#888] text-zinc-400">vs mês ant.</span>}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Gastos Variáveis */}
      <div className="relative overflow-hidden
                      bg-white dark:bg-[#18181B]
                      border border-zinc-200/80 dark:border-white/5
                      rounded-2xl
                      hover:dark:border-amber-500/20 transition-all duration-300">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-amber-500/40 via-amber-400/15 to-transparent" />
        <div className="p-3.5 sm:p-5">
          <div className="flex items-center justify-between mb-2 sm:mb-3">
            <span className="text-xs dark:text-[#B8B8B8] text-zinc-500 font-semibold uppercase tracking-wider">Gastos Variáveis</span>
            <span className="p-2 rounded-xl dark:bg-amber-500/10 bg-amber-50 shrink-0">
              <BarChart2 size={14} className="text-amber-600 dark:text-amber-400" />
            </span>
          </div>
          {loading ? <Skeleton /> : (
            <>
              <p className="text-base sm:text-2xl font-display font-bold tabular-nums data-num text-zinc-900 dark:text-white">
                {formatarMoeda(resumo.totalVariaveis)}
              </p>
              <div className="mt-1.5 flex items-center gap-1.5">
                <Trend atual={resumo.totalVariaveis} anterior={resumoAnterior?.totalVariaveis} />
                {resumoAnterior !== undefined && <span className="text-xs dark:text-[#888] text-zinc-400">vs mês ant.</span>}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Faturas Cartão */}
      <div className={`relative overflow-hidden ${compact ? '' : 'col-span-2 lg:col-span-1'}
                      bg-white dark:bg-[#18181B]
                      border border-zinc-200/80 dark:border-white/5
                      rounded-2xl
                      hover:dark:border-rose-500/20 transition-all duration-300`}>
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-rose-500/40 via-rose-400/15 to-transparent" />
        <div className="p-3.5 sm:p-5">
          <div className="flex items-center justify-between mb-2 sm:mb-3">
            <span className="text-xs dark:text-[#B8B8B8] text-zinc-500 font-semibold uppercase tracking-wider">Faturas Cartão</span>
            <span className="p-2 rounded-xl dark:bg-rose-500/10 bg-rose-50 shrink-0">
              <CreditCard size={14} className="text-rose-600 dark:text-rose-400" />
            </span>
          </div>
          {loading ? <Skeleton /> : (
            <>
              <p className="text-base sm:text-2xl font-display font-bold tabular-nums data-num text-zinc-900 dark:text-white">
                {formatarMoeda(resumo.totalFaturasCartao)}
              </p>
              <div className="mt-1.5 flex items-center gap-1.5">
                <Trend atual={resumo.totalFaturasCartao} anterior={resumoAnterior?.totalFaturasCartao} />
                {resumoAnterior !== undefined && <span className="text-xs dark:text-[#888] text-zinc-400">vs mês ant.</span>}
              </div>
            </>
          )}
        </div>
      </div>

    </div>
  );
}
