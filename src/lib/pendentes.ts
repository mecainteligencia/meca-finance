import { supabase } from './supabase';
import type { Transacao } from '@/types';

/**
 * Lançamentos esperando classificação: gasto sem categoria, ou receita de conta
 * sem origem (estorno de cartão não tem origem). Só os criados nos últimos 30 dias:
 * pendência antiga que ninguém classificou não pode deixar o aviso aceso para sempre.
 * Só aparece no app (aviso no topo e lista no dashboard): classificar não tem prazo,
 * então não vira notificação — essas ficam para contas a pagar.
 */
const DIAS = 30;

function base(select: string, opts?: { count: 'exact'; head: true }) {
  return supabase
    .from('transacoes')
    .select(select, opts)
    .gte('created_at', new Date(Date.now() - DIAS * 86_400_000).toISOString())
    .not('descricao', 'ilike', '%pagamento de fatura%');
}

const gastos = (select: string, opts?: { count: 'exact'; head: true }) =>
  base(select, opts).lt('valor', 0).is('categoria_id', null);

const receitas = (select: string, opts?: { count: 'exact'; head: true }) =>
  base(select, opts)
    .gt('valor', 0)
    .is('origem_receita_id', null)
    .neq('metodos_pagamento.tipo', 'cartao_credito');

export async function contarPendentes(): Promise<{ gastos: number; receitas: number }> {
  const head = { count: 'exact', head: true } as const;
  const [g, r] = await Promise.all([
    gastos('id', head),
    receitas('id, metodos_pagamento!inner(tipo)', head),
  ]);
  if (g.error || r.error) throw g.error ?? r.error;
  return { gastos: g.count ?? 0, receitas: r.count ?? 0 };
}

export async function listarPendentes(): Promise<Transacao[]> {
  const [g, r] = await Promise.all([
    gastos('*, categorias(*), metodos_pagamento(*)'),
    receitas('*, categorias(*), metodos_pagamento!inner(*)'),
  ]);
  if (g.error || r.error) throw g.error ?? r.error;
  return ([...(g.data ?? []), ...(r.data ?? [])] as unknown as Transacao[])
    .sort((a, b) => b.data_transacao.localeCompare(a.data_transacao));
}

/** "3 gastos sem categoria e 1 receita sem origem" */
export function descreverPendentes(p: { gastos: number; receitas: number }): string {
  const partes: string[] = [];
  if (p.gastos) partes.push(`${p.gastos} ${p.gastos > 1 ? 'gastos' : 'gasto'} sem categoria`);
  if (p.receitas) partes.push(`${p.receitas} ${p.receitas > 1 ? 'receitas' : 'receita'} sem origem`);
  return partes.join(' e ');
}
