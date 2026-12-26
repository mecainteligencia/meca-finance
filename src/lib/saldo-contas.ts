import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase, buscarTudo } from './supabase';
import { dataFaturaDe, hojeISO } from './dateUtils';

export interface SaldoConta {
  id: string;
  nome: string;
  /** Saldo informado pelo banco no último OFX importado (0 se nunca veio). */
  saldoBanco: number;
  saldoBancoEm: string | null;
  lancamentosDepois: number;
  /** Saldo do banco + o que foi lançado na conta depois da data dele. */
  hoje: number;
}

/**
 * Todas as contas à vista. Sem saldo vindo de OFX, a conta entra como zero. Transferências entre contas
 * próprias não são gravadas na importação, então ficam de fora da estimativa
 * até o próximo OFX trazer o saldo de novo. Sem as colunas (schema.sql antigo),
 * devolve lista vazia.
 */
export async function buscarSaldosContas(db: SupabaseClient = supabase): Promise<SaldoConta[]> {
  const { data, error } = await db
    .from('metodos_pagamento')
    .select('id, nome, saldo_banco, saldo_banco_em')
    .eq('tipo', 'a_vista')
    .order('nome');
  if (error || !data?.length) return [];
  return Promise.all(data.map(async c => {
    if (c.saldo_banco == null) return { id: c.id, nome: c.nome, saldoBanco: 0, saldoBancoEm: null, lancamentosDepois: 0, hoje: 0 };
    // Paginado: com o saldo do banco antigo, os lançamentos posteriores passam de 1000.
    const { data: tx } = await buscarTudo<{ valor: number }>((de, ate) => db
      .from('transacoes')
      .select('valor')
      .eq('metodo_pagamento_id', c.id)
      .gt('data_transacao', c.saldo_banco_em)
      .order('id')
      .range(de, ate));
    const saldoBanco = Number(c.saldo_banco);
    return {
      id: c.id,
      nome: c.nome,
      saldoBanco,
      saldoBancoEm: c.saldo_banco_em,
      lancamentosDepois: tx?.length ?? 0,
      hoje: saldoBanco + (tx ?? []).reduce((s, t) => s + Number(t.valor), 0),
    };
  }));
}

export interface CartaoNaoPago { nome: string; valor: number }

/**
 * O que já foi gasto no cartão e ainda não saiu da conta: a fatura aberta e a fechada
 * anterior, cada uma só deixa de contar quando marcada como paga em Contas a Pagar
 * (conta "fatura_cartao" do cartão). Parcelas de faturas futuras ficam de fora.
 */
export async function buscarCartaoNaoPago(db: SupabaseClient = supabase): Promise<CartaoNaoPago[]> {
  const [{ data: cartoes }, { data: contas }] = await Promise.all([
    db.from('metodos_pagamento').select('id, nome, tipo, dia_fechamento').eq('tipo', 'cartao_credito'),
    db.from('contas_agendadas').select('id, metodo_pagamento_id, ano_inicio, mes_inicio').eq('tipo', 'fatura_cartao').eq('ativo', true),
  ]);
  if (!cartoes?.length) return [];

  const mesIdx = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
  const hoje = hojeISO();
  // Fatura aberta de cada cartão e a anterior (fechada, talvez ainda não paga).
  const meses = new Map(cartoes.map(c => {
    const aberta = mesIdx(dataFaturaDe(hoje, c));
    return [c.id, [aberta - 1, aberta]];
  }));
  const todos = [...meses.values()].flat();
  const iso = (i: number) => `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}-01`;

  const contaDoCartao = new Map((contas ?? []).map(c => [c.id, c.metodo_pagamento_id as string]));
  const [{ data: pagos }, { data: tx }] = await Promise.all([
    contaDoCartao.size
      ? db.from('pagamentos_mensais').select('conta_id, ano, mes')
          .in('conta_id', [...contaDoCartao.keys()]).eq('pago', true)
          .gte('ano', Math.floor(Math.min(...todos) / 12))
      : Promise.resolve({ data: [] as { conta_id: string; ano: number; mes: number }[] }),
    buscarTudo<{ metodo_pagamento_id: string; valor: number; data_fatura: string }>((de, ate) => db
      .from('transacoes')
      .select('metodo_pagamento_id, valor, data_fatura')
      .in('metodo_pagamento_id', cartoes.map(c => c.id))
      .lt('valor', 0)
      .gte('data_fatura', iso(Math.min(...todos)))
      .lte('data_fatura', iso(Math.max(...todos)))
      .order('id')
      .range(de, ate)),
  ]);
  // Fatura que venceu antes de o cartão entrar no app já foi paga lá fora.
  // ponytail: cartão manual sem dia de fechamento põe a compra no mês dela; cadastrado
  // depois do vencimento, as compras do mês só entram aqui no mês seguinte.
  const inicio = new Map((contas ?? []).map(c => [c.metodo_pagamento_id as string, c.ano_inicio * 12 + c.mes_inicio - 1]));
  const pago = new Set((pagos ?? []).map(p => `${contaDoCartao.get(p.conta_id)}|${p.ano * 12 + p.mes - 1}`));

  const soma: Record<string, number> = {};
  for (const t of tx ?? []) {
    const m = mesIdx(t.data_fatura);
    if (!meses.get(t.metodo_pagamento_id)?.includes(m) || pago.has(`${t.metodo_pagamento_id}|${m}`)
      || m < (inicio.get(t.metodo_pagamento_id) ?? 0)) continue;
    soma[t.metodo_pagamento_id] = (soma[t.metodo_pagamento_id] ?? 0) - Number(t.valor);
  }
  return cartoes.filter(c => soma[c.id] > 0).map(c => ({ nome: c.nome, valor: soma[c.id] }))
    .sort((a, b) => b.valor - a.valor);
}
