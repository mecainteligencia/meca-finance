'use client';

import { useState, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { supabase, buscarTudo } from '@/lib/supabase';
import { formatarMoeda } from '@/lib/dateUtils';
import { acharRecorrentes, normalizar } from '@/lib/recorrentes';
import type { MetodoPagamento, Transacao } from '@/types';

const MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const N = 6;

interface Props {
  cartao: MetodoPagamento;
}

export default function CardProjection({ cartao }: Props) {
  const [porMes, setPorMes] = useState<{ chave: string; total: number; parcelas: number; previsto: number }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { carregar(); }, [cartao.id]);

  async function carregar() {
    setLoading(true);
    const hoje = new Date();
    const timeline = Array.from({ length: N }, (_, i) => {
      const d = new Date(hoje.getFullYear(), hoje.getMonth() + i, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });

    // Uma query só cobre o passado (de onde saem as recorrentes) e o futuro (o que já está lançado).
    const passado = new Date(hoje.getFullYear(), hoje.getMonth() - N, 1);
    const inicio = `${passado.getFullYear()}-${String(passado.getMonth() + 1).padStart(2, '0')}-01`;
    const [yf, mf] = timeline[N - 1].split('-').map(Number);
    const fim = `${timeline[N - 1]}-${new Date(yf, mf, 0).getDate()}`;

    const { data } = await buscarTudo((de, ate) => supabase
      .from('transacoes')
      .select('valor, descricao, data_fatura, parcela_total')
      .eq('metodo_pagamento_id', cartao.id)
      .lt('valor', 0)
      .gte('data_fatura', inicio)
      .lte('data_fatura', fim)
      .order('id')
      .range(de, ate));

    const linhas = (data ?? []) as Partial<Transacao>[];

    const agrupado: Record<string, { total: number; parcelas: number }> = {};
    const descricoesDoMes: Record<string, Set<string>> = {};
    for (const mes of timeline) { agrupado[mes] = { total: 0, parcelas: 0 }; descricoesDoMes[mes] = new Set(); }
    for (const t of linhas) {
      if (!t.data_fatura) continue;
      const chave = t.data_fatura.slice(0, 7);
      if (!agrupado[chave]) continue;
      agrupado[chave].total += Math.abs(t.valor!);
      descricoesDoMes[chave].add(normalizar(t.descricao!));
      if ((t.parcela_total ?? 1) > 1) agrupado[chave].parcelas += 1;
    }

    // Assinaturas e contas fixas do cartão. Parcelas ficam de fora: elas já aparecem
    // lançadas nos meses futuros, incluí-las contaria duas vezes.
    const recorrentes = acharRecorrentes(
      linhas
        .filter(t => t.data_fatura && t.data_fatura.slice(0, 7) < timeline[0] && (t.parcela_total ?? 1) === 1)
        .map(t => ({ descricao: t.descricao!, valor: t.valor!, data: t.data_fatura! })),
      3,
    );

    setPorMes(timeline.map((chave, i) => ({
      chave,
      ...agrupado[chave],
      // O mês corrente já fechou ou está fechando: não estima nada por cima dele.
      previsto: i === 0 ? 0 : recorrentes
        .filter(r => !descricoesDoMes[chave].has(r.chave))
        .reduce((s, r) => s + r.mediaMensal, 0),
    })));
    setLoading(false);
  }

  if (loading) {
    return <div className="card p-5 h-32 flex items-center justify-center"><div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" /></div>;
  }

  const max = Math.max(...porMes.map(p => p.total + p.previsto), 1);
  const temPrevisao = porMes.some(p => p.previsto > 0);

  return (
    <div className="card p-5">
      <h3 className="text-sm font-semibold text-zinc-800 dark:text-white mb-4">Próximas faturas — {cartao.nome}</h3>
      <div className="space-y-2.5">
        {porMes.map((p, i) => {
          const [y, m] = p.chave.split('-');
          const pct = (p.total / max) * 100;
          const pctPrev = (p.previsto / max) * 100;
          return (
            <div key={p.chave} className="flex items-center gap-3">
              <span className={`text-xs w-14 shrink-0 ${i === 0 ? 'text-primary font-medium' : 'text-zinc-600 dark:text-[#888]'}`}>
                {MESES[parseInt(m) - 1]}/{y.slice(2)}
              </span>
              <div className="flex-1 h-6 bg-zinc-200 dark:bg-white/10 rounded-lg overflow-hidden relative flex">
                <div className="h-full transition-all duration-500"
                  style={{ width: `${pct}%`, backgroundColor: i === 0 ? 'rgb(var(--cor-primaria))' : 'rgb(var(--cor-primaria)/0.4)' }} />
                {pctPrev > 0 && (
                  <div className="h-full transition-all duration-500"
                    style={{ width: `${pctPrev}%`, backgroundImage: 'repeating-linear-gradient(45deg, rgb(var(--cor-primaria)/0.45) 0 4px, transparent 4px 8px)' }} />
                )}
              </div>
              <span className="text-xs tabular-nums w-24 text-right text-zinc-800 dark:text-white font-medium shrink-0">
                {p.total > 0 ? formatarMoeda(p.total) : '—'}
                {p.previsto > 0 && (
                  <span className="block text-[10px] font-normal text-zinc-500 dark:text-[#888]">
                    + {formatarMoeda(p.previsto)}
                  </span>
                )}
              </span>
              {p.parcelas > 0 && (
                <span className="text-[10px] text-primary bg-primary/10 px-1.5 py-0.5 rounded-full shrink-0 w-16 text-center">
                  {p.parcelas} parc.
                </span>
              )}
              {p.parcelas === 0 && <span className="w-16 shrink-0" />}
            </div>
          );
        })}
      </div>
      {temPrevisao && (
        <p className="text-[11px] text-zinc-500 dark:text-[#888] mt-3">
          A parte hachurada é estimativa: assinaturas e contas fixas deste cartão que se repetiram
          em 3+ dos últimos 6 meses e ainda não foram lançadas no mês.
        </p>
      )}
    </div>
  );
}
