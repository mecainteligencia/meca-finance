'use client';

import { useState, useEffect } from 'react';
import { CreditCard, CalendarClock, ChevronDown, ChevronRight } from 'lucide-react';
import { supabase, buscarTudo } from '@/lib/supabase';
import { formatarMoeda } from '@/lib/dateUtils';
import type { MetodoPagamento, Transacao } from '@/types';
import { TIPOS, tipoCompra, vazio, somaTipos, BarraTipos, LegendaTipos, type PorTipo } from './tiposCompra';

const MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const N_MESES = 6; // fatura atual + 5 próximas

function chaveMes(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function rotuloMes(chave: string) {
  const [y, m] = chave.split('-');
  return `${MESES[parseInt(m) - 1]}/${y.slice(2)}`;
}

interface Props {
  cartoes: MetodoPagamento[];
  onAbrirCartao: (c: MetodoPagamento) => void;
}

export default function CardsOverview({ cartoes, onAbrirCartao }: Props) {
  // matriz[cartaoId][chaveMes] = total da fatura
  const [matriz, setMatriz] = useState<Record<string, Record<string, number>>>({});
  // Divisão parcelas/à vista da fatura do mês corrente, por cartão
  const [tipos, setTipos] = useState<Record<string, PorTipo>>({});
  const [aberto, setAberto] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Linha do tempo: começa no mês corrente
  const hoje = new Date();
  const timeline: string[] = Array.from({ length: N_MESES }, (_, i) =>
    chaveMes(new Date(hoje.getFullYear(), hoje.getMonth() + i, 1))
  );

  useEffect(() => { carregar(); }, [cartoes.map(c => c.id).join(',')]);

  async function carregar() {
    setLoading(true);
    if (!cartoes.length) { setLoading(false); return; }

    const inicio = `${timeline[0]}-01`;
    const ultimoMes = timeline[timeline.length - 1];
    const [yf, mf] = ultimoMes.split('-').map(Number);
    const fim = `${ultimoMes}-${new Date(yf, mf, 0).getDate()}`;

    // Paginado: vários meses de cartão passam das 1000 linhas que o banco devolve por consulta.
    const { data } = await buscarTudo((de, ate) => supabase
      .from('transacoes')
      .select('metodo_pagamento_id, valor, data_fatura, parcela_num, parcela_total')
      .in('metodo_pagamento_id', cartoes.map(c => c.id))
      .lt('valor', 0)
      .gte('data_fatura', inicio)
      .lte('data_fatura', fim)
      .order('id')
      .range(de, ate));

    const m: Record<string, Record<string, number>> = {};
    const tp: Record<string, PorTipo> = {};
    for (const c of cartoes) { m[c.id] = {}; tp[c.id] = vazio(); }
    for (const t of (data ?? []) as Partial<Transacao>[]) {
      if (!t.metodo_pagamento_id || !t.data_fatura) continue;
      const chave = t.data_fatura.slice(0, 7);
      m[t.metodo_pagamento_id][chave] = (m[t.metodo_pagamento_id][chave] ?? 0) + Math.abs(t.valor!);
      if (chave === timeline[0]) tp[t.metodo_pagamento_id][tipoCompra(t as Transacao)] += Math.abs(t.valor!);
    }
    setMatriz(m);
    setTipos(tp);
    setLoading(false);
  }

  if (loading) {
    return <div className="h-40 flex items-center justify-center"><div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" /></div>;
  }

  const totalPorMes = timeline.map(mes =>
    cartoes.reduce((s, c) => s + (matriz[c.id]?.[mes] ?? 0), 0)
  );
  const faturaAtualConsolidada = totalPorMes[0];
  const totalProximos = totalPorMes.reduce((s, v) => s + v, 0);
  const tiposTodos = vazio();
  for (const c of cartoes) for (const { id } of TIPOS) tiposTodos[id] += tipos[c.id]?.[id] ?? 0;
  const pctParcelado = faturaAtualConsolidada > 0
    ? Math.round(((tiposTodos.andamento + tiposTodos.novas) / faturaAtualConsolidada) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Cards de destaque */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="card p-5 border border-rose-500/20">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-zinc-500 uppercase tracking-wider">Fatura atual (todos)</span>
            <span className="p-2 rounded-xl bg-rose-400/10"><CreditCard size={14} className="text-rose-600" /></span>
          </div>
          <p className="text-2xl font-bold text-zinc-900 dark:text-white">{formatarMoeda(faturaAtualConsolidada)}</p>
          <p className="text-xs text-zinc-500 mt-1">
            {rotuloMes(timeline[0])}
            {faturaAtualConsolidada > 0 && <span> · {pctParcelado}% parcelado</span>}
          </p>
          <div className="mt-3"><BarraTipos valores={tiposTodos} altura="h-1.5" /></div>
        </div>
        <div className="card p-5 border dark:border-primary/15">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-zinc-500 dark:text-[#888] uppercase tracking-wider">A pagar nos próximos {N_MESES} meses</span>
            <span className="p-2 rounded-xl bg-primary/10"><CalendarClock size={14} className="text-primary" /></span>
          </div>
          <p className="text-2xl font-bold text-zinc-900 dark:text-white data-num">{formatarMoeda(totalProximos)}</p>
          <p className="text-xs text-zinc-500 mt-1">Inclui parcelas já lançadas</p>
        </div>
      </div>

      {/* Mobile: lista por cartão */}
      <div className="lg:hidden card p-5 space-y-3">
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-zinc-800 dark:text-white">Faturas por cartão</h3>
          {faturaAtualConsolidada > 0 && <LegendaTipos />}
        </div>
        {cartoes.map(c => {
          const faturaAtual = matriz[c.id]?.[timeline[0]] ?? 0;
          const proximoMes = matriz[c.id]?.[timeline[1]] ?? 0;
          const tc = tipos[c.id] ?? vazio();
          const estaAberto = aberto === c.id;
          return (
            <div key={c.id} className="rounded-2xl bg-zinc-50 dark:bg-white/5 border border-zinc-200/60 dark:border-white/5">
              <button
                onClick={() => setAberto(estaAberto ? null : c.id)}
                disabled={faturaAtual === 0}
                aria-expanded={estaAberto}
                className="w-full text-left p-4"
              >
                <div className="flex items-center gap-3">
                  <span className="p-2 rounded-xl bg-zinc-100 dark:bg-white/5 shrink-0">
                    <CreditCard size={15} className="text-zinc-500 dark:text-zinc-400" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-zinc-800 dark:text-white truncate">{c.nome}</p>
                    <p className="text-xs text-zinc-400 dark:text-[#888] mt-0.5">
                      {rotuloMes(timeline[0])}
                      {proximoMes > 0 && <span className="ml-2 text-zinc-300 dark:text-zinc-600">próx. {formatarMoeda(proximoMes).replace('R$', 'R$ ').trim()}</span>}
                    </p>
                  </div>
                  <span className={`text-base font-bold tabular-nums shrink-0 ${faturaAtual > 0 ? 'text-zinc-900 dark:text-white' : 'text-zinc-300 dark:text-zinc-600'}`}>
                    {faturaAtual > 0 ? formatarMoeda(faturaAtual) : '—'}
                  </span>
                  {faturaAtual > 0 && (
                    <ChevronDown size={14} className={`text-zinc-400 shrink-0 transition-transform ${estaAberto ? 'rotate-180' : ''}`} />
                  )}
                </div>
                {somaTipos(tc) > 0 && <div className="mt-3"><BarraTipos valores={tc} altura="h-[3px]" /></div>}
              </button>
              {estaAberto && (
                <div className="px-4 pb-3 -mt-1 space-y-1.5 animate-fade-in">
                  {TIPOS.map(({ id, label, cor }) => (
                    <div key={id} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 text-zinc-500 dark:text-[#888]">
                        <span className="w-2 h-2 rounded-sm" style={{ background: cor }} />{label}
                      </span>
                      <span className="tabular-nums font-medium text-zinc-800 dark:text-white">
                        {tc[id] > 0 ? formatarMoeda(tc[id]) : '—'}
                      </span>
                    </div>
                  ))}
                  <button
                    onClick={() => onAbrirCartao(c)}
                    className="flex w-fit items-center gap-0.5 ml-auto pt-1 text-xs font-medium text-primary"
                  >
                    Ver fatura completa <ChevronRight size={13} />
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {cartoes.length > 1 && (
          <div className="flex items-center justify-between pt-2 border-t border-zinc-200/60 dark:border-white/5">
            <span className="text-xs font-semibold text-zinc-500 dark:text-[#888] uppercase tracking-wider">Total {rotuloMes(timeline[0])}</span>
            <span className="text-base font-bold text-zinc-900 dark:text-white tabular-nums">{formatarMoeda(faturaAtualConsolidada)}</span>
          </div>
        )}
      </div>

      {/* Desktop: tabela cartões x meses */}
      <div className="hidden lg:block card p-5">
        <h3 className="text-sm font-semibold text-zinc-800 dark:text-white mb-4">Faturas por mês</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[560px]">
            <thead>
              <tr className="text-xs text-zinc-500 uppercase tracking-wider">
                <th className="text-left font-medium px-2 py-2">Cartão</th>
                {timeline.map((mes, i) => (
                  <th key={mes} className={`text-right font-medium px-2 py-2 ${i === 0 ? 'text-primary' : ''}`}>
                    {rotuloMes(mes)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/50">
              {cartoes.map(c => (
                <tr key={c.id} className="hover:bg-zinc-200/30">
                  <td className="px-2 py-2.5">
                    <span className="flex items-center gap-2 text-zinc-800 dark:text-[#B8B8B8]">
                      <CreditCard size={14} className="text-zinc-500" /> {c.nome}
                    </span>
                  </td>
                  {timeline.map((mes, i) => {
                    const v = matriz[c.id]?.[mes] ?? 0;
                    return (
                      <td key={mes} className={`text-right px-2 py-2.5 tabular-nums text-xs ${
                        v > 0 ? (i === 0 ? 'text-zinc-900 dark:text-white font-medium' : 'text-zinc-700 dark:text-zinc-300') : 'text-zinc-300 dark:text-zinc-600'
                      }`}>
                        {v > 0 ? formatarMoeda(v).replace('R$', '').trim() : '—'}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="border-t-2 border-zinc-300 dark:border-white/10 bg-zinc-200/30 dark:bg-white/[0.02]">
                <td className="px-2 py-2.5 font-bold text-zinc-900 dark:text-white">Total</td>
                {totalPorMes.map((v, i) => (
                  <td key={i} className={`text-right px-2 py-2.5 tabular-nums text-xs font-bold ${i === 0 ? 'text-primary' : 'text-zinc-900 dark:text-white'}`}>
                    {v > 0 ? formatarMoeda(v).replace('R$', '').trim() : '—'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-zinc-400 mt-3">Valores em R$. A coluna destacada é a fatura do mês atual.</p>
      </div>
    </div>
  );
}
