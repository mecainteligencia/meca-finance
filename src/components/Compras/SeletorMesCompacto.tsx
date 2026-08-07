'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { FiltroMes } from '@/types';

const ABREV = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** Últimos N meses (mais recente primeiro), a partir de hoje. */
function ultimosMeses(qtd = 12): FiltroMes[] {
  const hoje = new Date();
  const arr: FiltroMes[] = [];
  for (let i = 0; i < qtd; i++) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
    arr.push({ ano: d.getFullYear(), mes: d.getMonth() + 1 });
  }
  return arr;
}

interface Props {
  filtro: FiltroMes;
  onChange: (f: FiltroMes) => void;
}

export default function SeletorMesCompacto({ filtro, onChange }: Props) {
  const [aberto, setAberto] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setAberto((v) => !v)}
        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-sm font-semibold
                   bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10
                   text-zinc-700 dark:text-white hover:bg-zinc-200 dark:hover:bg-white/10 transition-colors"
      >
        {ABREV[filtro.mes - 1]}
        <ChevronDown size={14} className={`transition-transform ${aberto ? 'rotate-180' : ''}`} />
      </button>

      {aberto && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setAberto(false)} />
          <div className="absolute right-0 mt-1 z-20 w-40 max-h-64 overflow-y-auto card p-1 rounded-xl">
            {ultimosMeses().map((m) => {
              const ativo = m.ano === filtro.ano && m.mes === filtro.mes;
              return (
                <button
                  key={`${m.ano}-${m.mes}`}
                  onClick={() => {
                    onChange(m);
                    setAberto(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors
                    ${ativo
                      ? 'bg-[#B5ED7A]/15 text-zinc-900 dark:text-[#B5ED7A] font-semibold'
                      : 'text-zinc-600 dark:text-[#B8B8B8] hover:bg-zinc-100 dark:hover:bg-white/5'}`}
                >
                  {MESES[m.mes - 1]} {m.ano}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
