'use client';

import { useState } from 'react';
import { Sparkles, ChevronDown, ChevronUp, Loader2, TrendingUp, TrendingDown, Minus, AlertTriangle } from 'lucide-react';
import { useMostrarEmojis } from '@/lib/emojis';
import type { InsightMensal } from '@/app/api/analise-mensal/route';

interface Props {
  insight: InsightMensal | null;
  carregando: boolean;
  mes: number;
  ano: number;
}

const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

const STATUS_CONFIG = {
  positivo: {
    border: 'border-emerald-200',
    bar: 'from-emerald-400/50 via-emerald-500/70 to-transparent',
    badge: 'bg-emerald-100 text-emerald-700',
    icon: TrendingDown,
    iconColor: 'text-emerald-600',
    sparkBg: 'bg-emerald-100',
    sparkColor: 'text-emerald-600',
  },
  neutro: {
    border: 'border-primary/20 dark:border-primary/15',
    bar: 'from-primary/30 via-primary/50 to-transparent',
    badge: 'bg-primary/10 text-[#131316] dark:bg-primary/15 dark:text-primary',
    icon: Minus,
    iconColor: 'text-primary',
    sparkBg: 'bg-primary/10 dark:bg-primary/10',
    sparkColor: 'text-primary',
  },
  alerta: {
    border: 'border-amber-200',
    bar: 'from-amber-400/50 via-amber-500/70 to-transparent',
    badge: 'bg-amber-100 text-amber-700',
    icon: TrendingUp,
    iconColor: 'text-amber-600',
    sparkBg: 'bg-amber-100',
    sparkColor: 'text-amber-600',
  },
};

export default function MonthlyInsight({ insight, carregando, mes, ano }: Props) {
  const [expandido, setExpandido] = useState(true);
  const mostrarEmojis = useMostrarEmojis();

  if (!carregando && !insight) return null;

  const cfg = insight ? STATUS_CONFIG[insight.status] ?? STATUS_CONFIG.neutro : STATUS_CONFIG.neutro;
  const StatusIcon = cfg.icon;

  return (
    <div className={`relative card border ${cfg.border} overflow-hidden`}>
      <div className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r ${cfg.bar}`} />

      {/* Header clicável */}
      <button
        onClick={() => setExpandido(v => !v)}
        className="w-full flex items-center justify-between px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2.5">
          <span className={`flex items-center justify-center w-7 h-7 rounded-lg ${cfg.sparkBg}`}>
            <Sparkles size={14} className={cfg.sparkColor} />
          </span>
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-zinc-800 dark:text-white">
              IA · {MESES[mes - 1]} {ano}
            </p>
            {insight && (
              <span className={`hidden sm:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${cfg.badge}`}>
                <StatusIcon size={10} />
                {insight.titulo}
              </span>
            )}
          </div>
        </div>
        {expandido ? (
          <ChevronUp size={15} className="text-zinc-400 shrink-0" />
        ) : (
          <ChevronDown size={15} className="text-zinc-400 shrink-0" />
        )}
      </button>

      {expandido && (
        <div className="px-4 pb-4">
          {carregando ? (
            <div className="flex items-center gap-2 text-sm text-zinc-400 py-2">
              <Loader2 size={13} className={`animate-spin ${cfg.sparkColor}`} />
              Gerando análise do mês…
            </div>
          ) : insight ? (
            <div className="space-y-2.5">
              {/* Status badge mobile */}
              <span className={`sm:hidden inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${cfg.badge}`}>
                <StatusIcon size={10} />
                {insight.titulo}
              </span>

              {/* Insights como pills */}
              <div className="flex flex-wrap gap-2">
                {insight.insights.map((item, i) => (
                  <div key={i} className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-100 dark:bg-white/5 rounded-xl text-xs text-zinc-700 dark:text-[#B8B8B8] font-medium">
                    {mostrarEmojis && <span>{item.icone}</span>}
                    <span>{item.texto}</span>
                  </div>
                ))}
              </div>

              {/* Alerta */}
              {insight.alerta && (
                <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-700">
                  <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                  {insight.alerta}
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
