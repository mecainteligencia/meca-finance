import { parcelaAtiva } from './dateUtils';

/**
 * Projeção de fluxo de caixa dos próximos meses.
 *
 * Separada da tela de propósito: é aqui que moram as regras de vigência e de
 * não-duplicação, que são o que pode dar errado sem aparecer na interface.
 *
 * Projeta a partir do mês SEGUINTE ao corrente. O mês em curso fica de fora
 * porque já está meio realizado — misturar "o que ainda vem" com "o que já
 * aconteceu" exigiria ratear estimativa por dia, e a Visão Anual já mostra o
 * mês corrente com receita recebida, prevista e gastos lançados.
 */

/** Só o que a projeção precisa saber de uma receita recorrente. */
export interface RecorrenteProjecao {
  valor: number;
  inicio: string;   // YYYY-MM-DD
  meses: number;
}

/** Só o que a projeção precisa saber de uma conta agendada. */
export interface ContaProjecao {
  id: string;
  valor_previsto: number | null;
  tipo: string;
  ano_inicio: number;
  mes_inicio: number;
  total_parcelas: number | null;
}

/** Mês já quitado de uma conta — evita projetar o que já foi pago. */
export interface PagamentoProjecao {
  conta_id: string;
  ano: number;
  mes: number;
}

export interface MesProjetado {
  ano: number;
  mes: number;            // 1-12
  receitaPrevista: number;
  contasFixas: number;
  parcelasCartao: number;
  gastoVariavel: number;
  sobra: number;
}

export interface DadosProjecao {
  /** Mês de referência: a projeção começa no mês seguinte a este. */
  ano: number;
  mes: number;            // 1-12
  meses: number;          // quantos meses projetar
  recorrentes: RecorrenteProjecao[];
  contas: ContaProjecao[];
  pagamentos: PagamentoProjecao[];
  /** Parcelas de cartão já lançadas, somadas por "ano-mes" da fatura. */
  parcelasPorMes: Map<string, number>;
  /** Quanto se espera gastar por mês fora do cartão e das contas fixas. */
  gastoVariavel: number;
}

export const chaveMes = (ano: number, mes: number) => `${ano}-${String(mes).padStart(2, '0')}`;

/** Recorrente vale neste mês? (inicio <= mês < inicio + meses) */
function recorrenteValeNoMes(r: RecorrenteProjecao, ano: number, mes: number): boolean {
  const [a, m] = r.inicio.split('-').map(Number);
  const diff = (ano - a) * 12 + (mes - m);
  return diff >= 0 && diff < r.meses;
}

/** Avança `n` meses a partir de ano/mês, atravessando a virada do ano. */
export function somarMeses(ano: number, mes: number, n: number): { ano: number; mes: number } {
  const total = ano * 12 + (mes - 1) + n;
  return { ano: Math.floor(total / 12), mes: (total % 12) + 1 };
}

export function montarProjecao(d: DadosProjecao): MesProjetado[] {
  // Um par (conta, mês) já quitado não volta como despesa a vencer.
  const quitados = new Set(d.pagamentos.map(p => `${p.conta_id}|${chaveMes(p.ano, p.mes)}`));

  const resultado: MesProjetado[] = [];

  for (let i = 1; i <= d.meses; i++) {
    const { ano, mes } = somarMeses(d.ano, d.mes, i);

    const receitaPrevista = d.recorrentes
      .filter(r => recorrenteValeNoMes(r, ano, mes))
      .reduce((s, r) => s + r.valor, 0);

    const contasFixas = d.contas
      .filter(c =>
        // Fatura de cartão fica de fora: esse dinheiro já aparece em parcelasCartao,
        // lançamento a lançamento. Somar os dois contaria a mesma compra duas vezes.
        c.tipo !== 'fatura_cartao'
        && c.valor_previsto != null
        && parcelaAtiva(c, ano, mes)
        && !quitados.has(`${c.id}|${chaveMes(ano, mes)}`),
      )
      .reduce((s, c) => s + (c.valor_previsto ?? 0), 0);

    const parcelasCartao = d.parcelasPorMes.get(chaveMes(ano, mes)) ?? 0;
    const gastoVariavel = d.gastoVariavel;

    resultado.push({
      ano,
      mes,
      receitaPrevista,
      contasFixas,
      parcelasCartao,
      gastoVariavel,
      sobra: receitaPrevista - contasFixas - parcelasCartao - gastoVariavel,
    });
  }

  return resultado;
}

/**
 * Gasto variável médio dos últimos `meses` meses fechados, para servir de
 * estimativa padrão. Ignora o mês corrente, que está incompleto e puxaria a
 * média para baixo, e meses sem nenhum gasto, que costumam ser anteriores ao
 * início do uso do app e não representam o padrão de consumo.
 */
export function mediaGastoVariavel(totaisPorMes: number[]): number {
  const comGasto = totaisPorMes.filter(v => v > 0);
  if (!comGasto.length) return 0;
  return comGasto.reduce((s, v) => s + v, 0) / comGasto.length;
}
