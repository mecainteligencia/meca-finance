import { supabase, buscarTudo } from './supabase';

export interface SaldoConta {
  id: string;
  nome: string;
  /** Saldo informado pelo banco no último OFX importado. */
  saldoBanco: number;
  saldoBancoEm: string;
  lancamentosDepois: number;
  /** Saldo do banco + o que foi lançado na conta depois da data dele. */
  hoje: number;
}

/**
 * Contas à vista que já têm saldo vindo de um OFX. Transferências entre contas
 * próprias não são gravadas na importação, então ficam de fora da estimativa
 * até o próximo OFX trazer o saldo de novo. Sem as colunas (schema.sql antigo),
 * devolve lista vazia.
 */
export async function buscarSaldosContas(): Promise<SaldoConta[]> {
  const { data, error } = await supabase
    .from('metodos_pagamento')
    .select('id, nome, saldo_banco, saldo_banco_em')
    .eq('tipo', 'a_vista')
    .not('saldo_banco', 'is', null)
    .order('nome');
  if (error || !data?.length) return [];
  return Promise.all(data.map(async c => {
    // Paginado: com o saldo do banco antigo, os lançamentos posteriores passam de 1000.
    const { data: tx } = await buscarTudo<{ valor: number }>((de, ate) => supabase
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
