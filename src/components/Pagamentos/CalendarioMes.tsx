'use client';

import { useState } from 'react';
import { Check, CreditCard, Loader2 } from 'lucide-react';
import { formatarMoeda } from '@/lib/dateUtils';

interface Conta {
  id: string;
  nome: string;
  valor_previsto: number | null;
  dia_vencimento: number;
  tipo: string;
}

interface Props {
  ano: number;
  mes: number;
  /** Só as contas ativas no mês. */
  contas: Conta[];
  pagamento: (c: Conta) => { pago: boolean; valor_pago: number | null } | undefined;
  toggling: string | null;
  onToggle: (c: Conta) => void;
}

const SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

/** Vencimentos do mês em grade: mostra onde as saídas se acumulam. A marcação
 *  continua sendo a mesma da tabela; aqui é só outra porta para ela. */
export default function CalendarioMes({ ano, mes, contas, pagamento, toggling, onToggle }: Props) {
  const [diaAberto, setDiaAberto] = useState<number | null>(null);

  const diasNoMes = new Date(ano, mes, 0).getDate();
  const offset = new Date(ano, mes - 1, 1).getDay();
  const hoje = new Date();
  const hojeZero = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const ehHoje = (d: number) => ano === hoje.getFullYear() && mes === hoje.getMonth() + 1 && d === hoje.getDate();

  // Dia 31 num mês de 30 aparece no último dia do mês.
  const porDia = new Map<number, Conta[]>();
  for (const c of contas) {
    const d = Math.min(c.dia_vencimento, diasNoMes);
    porDia.set(d, [...(porDia.get(d) ?? []), c]);
  }

  const status = (c: Conta, d: number) =>
    pagamento(c)?.pago ? 'pago' : new Date(ano, mes - 1, d) < hojeZero ? 'atrasado' : 'pendente';
  const COR = { pago: 'bg-emerald-500', pendente: 'bg-amber-500', atrasado: 'bg-rose-500' };

  // Fatura não entra no total: é lembrete, o gasto já está nas transações do cartão.
  const valor = (c: Conta) => {
    if (c.tipo === 'fatura_cartao') return 0;
    const pg = pagamento(c);
    return (pg?.pago ? pg.valor_pago : null) ?? c.valor_previsto ?? 0;
  };

  const doDia = diaAberto ? porDia.get(diaAberto) ?? [] : [];

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-700/60 p-3 sm:p-4 space-y-3">
      <div className="grid grid-cols-7 gap-1 text-center">
        {SEMANA.map((s, i) => (
          <span key={i} className="text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 pb-1">{s}</span>
        ))}
        {Array.from({ length: offset }, (_, i) => <span key={`v${i}`} />)}
        {Array.from({ length: diasNoMes }, (_, i) => {
          const d = i + 1;
          const lista = porDia.get(d) ?? [];
          const total = lista.reduce((s, c) => s + valor(c), 0);
          const aberto = diaAberto === d;
          return (
            <button key={d}
              onClick={() => lista.length && setDiaAberto(aberto ? null : d)}
              disabled={!lista.length}
              className={`min-h-[52px] sm:min-h-[68px] rounded-lg p-1 sm:p-1.5 flex flex-col items-start gap-1 text-left transition-colors
                          ${lista.length ? 'bg-zinc-50 dark:bg-white/[0.03] hover:bg-zinc-100 dark:hover:bg-white/[0.06]' : 'cursor-default'}
                          ${aberto ? 'ring-1 ring-primary' : ''}`}>
              <span className={`text-[11px] tabular-nums leading-none ${
                ehHoje(d)
                  ? 'bg-primary text-[#131316] font-bold rounded-full w-5 h-5 -m-0.5 flex items-center justify-center'
                  : lista.length ? 'text-zinc-700 dark:text-zinc-200 font-semibold' : 'text-zinc-300 dark:text-zinc-600'
              }`}>{d}</span>
              {lista.length > 0 && (
                <>
                  <span className="flex flex-wrap gap-0.5">
                    {lista.map(c => <span key={c.id} className={`w-1.5 h-1.5 rounded-full ${COR[status(c, d)]}`} />)}
                  </span>
                  {total > 0 && (
                    <span className="mt-auto w-full truncate text-[9px] sm:text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                      {formatarMoeda(total, true)}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex gap-3 text-[10px] text-zinc-400 dark:text-zinc-500">
        <span className="flex items-center gap-1"><span className={`w-1.5 h-1.5 rounded-full ${COR.pendente}`} />pendente</span>
        <span className="flex items-center gap-1"><span className={`w-1.5 h-1.5 rounded-full ${COR.atrasado}`} />atrasada</span>
        <span className="flex items-center gap-1"><span className={`w-1.5 h-1.5 rounded-full ${COR.pago}`} />paga</span>
      </div>

      {diaAberto && doDia.length > 0 && (
        <div className="border-t border-zinc-200 dark:border-zinc-700/60 pt-3 space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
            Dia {diaAberto}
          </p>
          {doDia.map(c => {
            const pago = pagamento(c)?.pago ?? false;
            const girando = toggling === `${c.id}-${mes}`;
            return (
              <div key={c.id} className="flex items-center gap-3 py-1.5">
                <button onClick={() => onToggle(c)} disabled={girando}
                  title={pago ? 'Marcar como não pago' : 'Marcar como pago'}
                  className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all active:scale-90 disabled:opacity-50 ${
                    pago ? 'bg-emerald-500 border-emerald-500' : 'border-zinc-300 dark:border-zinc-600 hover:border-primary'
                  }`}>
                  {girando
                    ? <Loader2 size={9} className="animate-spin text-zinc-400" />
                    : pago && <Check size={10} className="text-white" strokeWidth={3} />}
                </button>
                {c.tipo === 'fatura_cartao' && <CreditCard size={11} className="text-sky-600 dark:text-sky-400 shrink-0" />}
                <span className={`flex-1 truncate text-sm ${pago ? 'line-through text-zinc-400' : 'text-zinc-800 dark:text-zinc-200'}`}>
                  {c.nome}
                </span>
                {valor(c) > 0 && (
                  <span className="text-sm tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">{formatarMoeda(valor(c))}</span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
