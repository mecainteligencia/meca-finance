'use client';

import { useEffect, useState } from 'react';
import { Landmark } from 'lucide-react';
import { formatarMoeda } from '@/lib/dateUtils';
import { buscarSaldosContas, type SaldoConta } from '@/lib/saldo-contas';

const dataBR = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/');

/** Saldo de cada conta, vindo do último OFX importado. Sem saldo nenhum, não aparece. */
export default function SaldoContas() {
  const [contas, setContas] = useState<SaldoConta[]>([]);

  useEffect(() => { buscarSaldosContas().then(setContas); }, []);

  if (!contas.length) return null;
  const total = contas.reduce((s, c) => s + c.hoje, 0);

  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Landmark size={15} className="text-primary shrink-0" />
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-[#B8B8B8]">Saldo nas contas</h3>
      </div>
      {contas.map(c => (
        <div key={c.id} className="min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200 truncate">{c.nome}</span>
            <span className={`text-sm font-bold tabular-nums ${c.hoje < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-zinc-900 dark:text-white'}`}>
              {formatarMoeda(c.hoje)}
            </span>
          </div>
          <p
            className="text-[11px] text-zinc-500 dark:text-[#888] tabular-nums"
            title="Transferências entre suas próprias contas não entram na estimativa. Importe um OFX novo para atualizar o saldo."
          >
            Banco em {dataBR(c.saldoBancoEm)}: {formatarMoeda(c.saldoBanco)}
            {c.lancamentosDepois > 0 && ` · + ${c.lancamentosDepois} lançamento${c.lancamentosDepois > 1 ? 's' : ''} depois`}
          </p>
        </div>
      ))}
      {contas.length > 1 && (
        <div className="flex items-baseline justify-between gap-2 border-t border-zinc-200 dark:border-white/5 pt-2">
          <span className="text-xs font-semibold text-zinc-500 dark:text-[#B8B8B8]">Total</span>
          <span className="text-sm font-bold tabular-nums text-zinc-900 dark:text-white">{formatarMoeda(total)}</span>
        </div>
      )}
    </div>
  );
}
