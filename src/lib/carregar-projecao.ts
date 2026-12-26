import type { SupabaseClient } from '@supabase/supabase-js';
import { buscarTudo } from './supabase';
import { mediaMensal, somarMeses, chaveMes, type DadosProjecao, type ContaProjecao, type RecorrenteProjecao } from './projecao';
import { ehTransferenciaInterna, ehPagamentoFatura } from './contasInternas';
import { mesAtual, parcelaAtiva } from './dateUtils';
import type { MetodoPagamento } from '@/types';

const MESES_PROJETADOS = 6;
/** Base da média do gasto variável: meses fechados, sem contar o corrente. */
const MESES_MEDIA = 3;

/** Lê do banco o que montarProjecao precisa. A aba Projeção e o conector usam a mesma
 * leitura, para a IA dar os números que a pessoa vê na tela. */
export async function carregarProjecao(db: SupabaseClient) {
  const { ano, mes } = mesAtual();

  // Janela de busca: do início da média até o fim da projeção. O limite superior é
  // o primeiro dia do mês seguinte, com `lt` — montar "dia 31" produziria datas
  // inexistentes como 2027-02-31, que o Postgres recusa.
  const ini = somarMeses(ano, mes, -MESES_MEDIA);
  const fim = somarMeses(ano, mes, MESES_PROJETADOS + 1);
  const de = `${ini.ano}-${String(ini.mes).padStart(2, '0')}-01`;
  const ateExclusivo = `${fim.ano}-${String(fim.mes).padStart(2, '0')}-01`;

  const respostas =
    await Promise.all([
      db.from('receitas_recorrentes').select('valor, inicio, meses').eq('ativo', true),
      db.from('contas_agendadas')
        .select('id, valor_previsto, tipo, ano_inicio, mes_inicio, total_parcelas, categoria_id')
        .eq('ativo', true)
        .not('valor_previsto', 'is', null),
      db.from('metodos_pagamento').select('id, tipo'),
      db.from('transferencia_termos').select('termo'),
      // Paginado: o banco devolve no máximo 1000 linhas por consulta.
      buscarTudo((ini, fim) => db.from('transacoes')
        .select('valor, data_fatura, descricao, metodo_pagamento_id, categoria_id')
        .gte('data_fatura', de)
        .lt('data_fatura', ateExclusivo)
        .order('id')
        .range(ini, fim)),
    ]);
  const [{ data: recs }, { data: contas }, { data: mets }, { data: termos }, { data: trans }] = respostas;

  const termosTransf = ((termos ?? []) as { termo: string }[]).map(t => t.termo);

  const cartaoIds = new Set(
    ((mets ?? []) as MetodoPagamento[]).filter(m => m.tipo === 'cartao_credito').map(m => m.id),
  );
  // Categorias que já têm conta cadastrada saem da média: elas são projetadas
  // na linha "Contas a pagar". Sem isso, aluguel e IPTU entrariam nas duas
  // linhas — a mesma despesa contada duas vezes.
  const categoriasComConta = new Set(
    ((contas ?? []) as { categoria_id: string | null }[])
      .map(c => c.categoria_id).filter(Boolean) as string[],
  );
  // Conta que só começa depois de agora: o que já saiu na categoria neste mês
  // não está em "Contas a pagar" e não pode sumir da projeção.
  const comContaNoMes = new Set(
    ((contas ?? []) as (ContaProjecao & { categoria_id: string | null })[]).filter(c => parcelaAtiva(c, ano, mes))
      .map(c => c.categoria_id).filter(Boolean) as string[],
  );

  const parcelasPorMes = new Map<string, number>();
  const outrosPorMes = new Map<string, number>();
  const receitaPorMes = new Map<string, number>();
  // Meses em que o app teve movimento. Base da média: mês anterior ao início do
  // uso é ausência de dado, não um mês de gasto zero — incluí-lo derrubaria a média.
  const mesesComDados = new Set<string>();
  let jaGastoNoMes = 0;
  let foraDaAgenda = 0;
  const atual = ano * 12 + mes;

  for (const t of (trans ?? []) as
    { valor: number; data_fatura: string; descricao: string;
      metodo_pagamento_id: string; categoria_id: string | null }[]) {
    if (!t.data_fatura) continue;
    // Pagamento de fatura não é gasto novo: as compras já entram uma a uma.
    if (ehPagamentoFatura(t.descricao ?? '')) continue;
    const [a, m] = t.data_fatura.split('-').map(Number);
    const k = chaveMes(a, m);
    const absoluto = a * 12 + m;
    const passado = absoluto < atual;
    if (passado) mesesComDados.add(k);

    if (t.valor > 0) {
      // Pix entre contas próprias não é receita — só o dinheiro trocando de bolso.
      if (passado && !ehTransferenciaInterna(t.descricao ?? '', termosTransf)) {
        receitaPorMes.set(k, (receitaPorMes.get(k) ?? 0) + t.valor);
      }
      continue;
    }

    const abs = Math.abs(t.valor);
    // Cartão do mês corrente em diante é compromisso já assumido: linha própria.
    if (cartaoIds.has(t.metodo_pagamento_id)) {
      if (!passado) parcelasPorMes.set(k, (parcelasPorMes.get(k) ?? 0) + abs);
      continue;
    }
    // Fora do cartão e fora do que já tem conta cadastrada = "outros gastos".
    if (t.categoria_id && categoriasComConta.has(t.categoria_id)) {
      if (absoluto === atual && !comContaNoMes.has(t.categoria_id)) foraDaAgenda += abs;
      continue;
    }
    if (passado) outrosPorMes.set(k, (outrosPorMes.get(k) ?? 0) + abs);
    else if (absoluto === atual) jaGastoNoMes += abs;
  }

  // Zero de mês em uso conta; mês sem dado nenhum não entra.
  const meses = [...mesesComDados];
  const media = mediaMensal(meses.map(k => outrosPorMes.get(k) ?? 0));
  const mediaReceita = mediaMensal(meses.map(k => receitaPorMes.get(k) ?? 0));

  return {
    dados: {
      ano, mes, meses: MESES_PROJETADOS,
      recorrentes: (recs ?? []) as RecorrenteProjecao[],
      contas: (contas ?? []) as ContaProjecao[],
      parcelasPorMes,
      jaGastoNoPrimeiroMes: jaGastoNoMes,
      contasForaDaAgendaNoPrimeiroMes: foraDaAgenda,
      receitaMedia: mediaReceita,
    } satisfies Omit<DadosProjecao, 'gastoVariavel'>,
    media,
    mediaReceita,
    mesesBase: meses.length,
    /** Alguma leitura falhou: a tela mostra o que veio; o conector não responde pela metade. */
    falhou: respostas.some(r => r.error),
  };
}
