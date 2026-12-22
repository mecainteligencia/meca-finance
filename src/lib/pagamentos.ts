import { supabase } from './supabase';

/**
 * Regrava `valor_pago` como a soma dos lançamentos vinculados àquela conta/mês.
 * Sem nenhum vínculo, cai no `valor_previsto` da conta — que é o comportamento
 * de quem marca no calendário sem escolher lançamento.
 *
 * Precisa ser chamado sempre que os vínculos mudam, inclusive quando um
 * lançamento vinculado é apagado: a FK zera o ponteiro, mas não a soma.
 */
export async function recomputarValorPago(pagamentoId: string): Promise<number | null> {
  const { data: vinculadas } = await supabase
    .from('transacoes').select('valor').eq('pagamento_mensal_id', pagamentoId);

  const linhas = vinculadas ?? [];
  let valor: number | null = linhas.reduce((s, t) => s + Math.round(Math.abs(t.valor) * 100), 0) / 100;

  if (linhas.length === 0) {
    const { data } = await supabase
      .from('pagamentos_mensais')
      .select('contas_agendadas(valor_previsto)')
      .eq('id', pagamentoId).maybeSingle();
    // O join aninhado às vezes chega como array — mesmo cuidado do resto do código.
    type Conta = { valor_previsto: number | null };
    const linha = data as unknown as { contas_agendadas: Conta | Conta[] | null } | null;
    const conta = Array.isArray(linha?.contas_agendadas) ? linha?.contas_agendadas[0] : linha?.contas_agendadas;
    valor = conta?.valor_previsto ?? null;
  }

  await supabase.from('pagamentos_mensais').update({ valor_pago: valor }).eq('id', pagamentoId);
  return valor;
}

/**
 * Apaga transações (por id ou pelo grupo de parcelas) e recalcula as contas a pagar
 * a que estavam vinculadas. Toda exclusão passa por aqui: apagar direto deixava o
 * valor_pago da conta inflado.
 */
export async function apagarTransacoes(coluna: 'id' | 'grupo_parcela', valores: string[]) {
  const { data } = await supabase
    .from('transacoes').select('pagamento_mensal_id')
    .in(coluna, valores).not('pagamento_mensal_id', 'is', null);
  // Apaga pelo filtro, não pela lista lida: se a leitura falhar, a exclusão ainda acontece.
  const { error } = await supabase.from('transacoes').delete().in(coluna, valores);
  for (const id of new Set((data ?? []).map(t => t.pagamento_mensal_id as string))) await recomputarValorPago(id);
  return { error };
}

/** Contas/mês afetadas por apagar estas transações, para recalcular depois. */
export async function pagamentosVinculados(transacaoIds: string[]): Promise<string[]> {
  if (!transacaoIds.length) return [];
  const { data } = await supabase
    .from('transacoes').select('pagamento_mensal_id')
    .in('id', transacaoIds).not('pagamento_mensal_id', 'is', null);
  return [...new Set((data ?? []).map(t => t.pagamento_mensal_id as string))];
}
