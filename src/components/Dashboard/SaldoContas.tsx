'use client';

import { useEffect, useState } from 'react';
import { Landmark } from 'lucide-react';
import { BotaoOlho } from '@/components/ValoresOcultos';
import { formatarMoeda } from '@/lib/dateUtils';
import { buscarSaldosContas, buscarCartaoNaoPago, type SaldoConta, type CartaoNaoPago } from '@/lib/saldo-contas';

const dataBR = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/');

/**
 * Saldo de cada conta (último OFX + lançamentos depois) e o que sobra livre depois de
 * descontar o cartão ainda não pago. Conta zerada não aparece, mas entra no total.
 */
export default function SaldoContas() {
  const [contas, setContas] = useState<SaldoConta[]>([]);
  const [cartoes, setCartoes] = useState<CartaoNaoPago[]>([]);

  useEffect(() => {
    buscarSaldosContas().then(setContas);
    buscarCartaoNaoPago().then(setCartoes);
  }, []);

  const visiveis = contas.filter(c => c.hoje !== 0);
  if (!visiveis.length && !cartoes.length) return null;
  const total = contas.reduce((s, c) => s + c.hoje, 0);
  const naoPago = cartoes.reduce((s, c) => s + c.valor, 0);
  const livre = total - naoPago;

  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Landmark size={15} className="text-primary shrink-0" />
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-[#B8B8B8]">Saldo nas contas</h3>
        <BotaoOlho className="p-1 -m-1 rounded-md text-zinc-400 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white transition-colors" />
      </div>
      {visiveis.map(c => (
        <div key={c.id} className="min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200 truncate">{c.nome}</span>
            <span className={`text-sm font-bold tabular-nums ${c.hoje < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-zinc-900 dark:text-white'}`}>
              {formatarMoeda(c.hoje)}
            </span>
          </div>
          {c.saldoBancoEm && <p
            className="text-[11px] text-zinc-500 dark:text-[#888] tabular-nums"
            title="Transferências entre suas próprias contas não entram na estimativa. Importe um OFX novo para atualizar o saldo."
          >
            Banco em {dataBR(c.saldoBancoEm)}: {formatarMoeda(c.saldoBanco)}
            {c.lancamentosDepois > 0 && ` · + ${c.lancamentosDepois} lançamento${c.lancamentosDepois > 1 ? 's' : ''} depois`}
          </p>}
        </div>
      ))}
      {(visiveis.length > 1 || cartoes.length > 0) && (
        <div className="flex items-baseline justify-between gap-2 border-t border-zinc-200 dark:border-white/5 pt-2">
          <span className="text-xs font-semibold text-zinc-500 dark:text-[#B8B8B8]">Total nas contas</span>
          <span className="text-sm font-bold tabular-nums text-zinc-900 dark:text-white">{formatarMoeda(total)}</span>
        </div>
      )}
      {cartoes.length > 0 && (
        <>
          {cartoes.map(c => (
            <div key={c.nome} className="flex items-baseline justify-between gap-2" title="Fatura aberta e a fechada anterior, até serem marcadas como pagas em Contas a Pagar">
              <span className="text-xs text-zinc-500 dark:text-[#888] truncate">{c.nome} · não pago</span>
              <span className="text-sm tabular-nums text-rose-600 dark:text-rose-400">− {formatarMoeda(c.valor)}</span>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-2 border-t border-zinc-200 dark:border-white/5 pt-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-[#B8B8B8]">Livre</span>
            <span className={`text-base font-bold tabular-nums ${livre < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-primary'}`}>{formatarMoeda(livre)}</span>
          </div>
        </>
      )}
    </div>
  );
}
