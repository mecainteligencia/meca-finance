'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { nomeMes } from '@/lib/dateUtils';
import type { FiltroMes } from '@/types';

interface Props {
  filtro: FiltroMes;
  onChange: (f: FiltroMes) => void;
}

export default function MonthSelector({ filtro, onChange }: Props) {
  function prev() {
    let mes = filtro.mes - 1;
    let ano = filtro.ano;
    if (mes < 1) { mes = 12; ano--; }
    onChange({ ano, mes });
  }

  function next() {
    let mes = filtro.mes + 1;
    let ano = filtro.ano;
    if (mes > 12) { mes = 1; ano++; }
    onChange({ ano, mes });
  }

  const hoje = new Date();
  const isFuturo = filtro.ano > hoje.getFullYear() ||
    (filtro.ano === hoje.getFullYear() && filtro.mes > hoje.getMonth() + 1);

  return (
    <div className="flex items-center gap-1 bg-white dark:bg-[#18181B] border border-zinc-200 dark:border-white/10 rounded-full px-0.5 py-0.5">
      <button
        onClick={prev}
        className="p-1 rounded-full text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
      >
        <ChevronLeft size={14} />
      </button>
      <span className="text-xs font-bold text-zinc-900 dark:text-white capitalize min-w-[96px] text-center tracking-tight">
        {nomeMes(filtro.mes, filtro.ano)}
      </span>
      <button
        onClick={next}
        disabled={isFuturo}
        className="p-1 rounded-full text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
      >
        <ChevronRight size={14} />
      </button>
    </div>
  );
}
