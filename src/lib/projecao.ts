import { parcelaAtiva } from './dateUtils';

/**
 * Projeção de fluxo de caixa dos próximos meses.
 *
 * Separada da tela de propósito: é aqui que moram as regras de vigência e de
 * não-duplicação, que são o que pode dar errado sem aparecer na interface.
 *
 * Cada mês responde "quanto este mês custa e rende por inteiro", incluindo o
 * corrente. Por isso conta agendada entra tendo sido paga ou não: já paga
 * continua sendo custo do mês. Quem quer o realizado puro olha a Visão Anual.
 *
 * As duas linhas de despesa não se sobrepõem por construção:
 *   - contasFixas  = o que está cadastrado em contas_agendadas
 *   - gastoVariavel = a média de tudo o mais (o chamador exclui da média os
 *     gastos de categorias que já têm conta cadastrada)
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

export interface MesProjetado {
  ano: number;
  mes: number;            // 1-12
  receitaPrevista: number;
  /** true quando a receita veio da média histórica, não de recorrente cadastrada. */
  receitaEstimada: boolean;
  contasFixas: number;
  parcelasCartao: number;
  gastoVariavel: number;
  sobra: number;
}

export interface DadosProjecao {
  /** Primeiro mês projetado — normalmente o corrente. */
  ano: number;
  mes: number;            // 1-12
  meses: number;          // quantos meses projetar, contando este
  recorrentes: RecorrenteProjecao[];
  contas: ContaProjecao[];
  /** Parcelas de cartão já lançadas, somadas por "ano-mes" da fatura. */
  parcelasPorMes: Map<string, number>;
  /** Quanto se espera gastar por mês fora do cartão e das contas cadastradas. */
  gastoVariavel: number;
  /**
   * Quanto desses "outros gastos" já saiu no primeiro mês. Serve de piso: um mês
   * que já gastou acima da média não vai fechar abaixo do que já gastou.
   */
  jaGastoNoPrimeiroMes?: number;
  /** Já pago no primeiro mês em categoria cuja conta só começa depois: é conta do
   *  mês, mas não está na agenda nem na média. */
  contasForaDaAgendaNoPrimeiroMes?: number;
  /**
   * Receita média dos meses fechados, usada como piso. O cadastro de recorrentes
   * costuma capturar só parte do que entra, e janelas vencidas zerariam meses que
   * na prática seguem rendendo — o piso evita anunciar rombo que não existe.
   */
  receitaMedia?: number;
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
  const resultado: MesProjetado[] = [];

  for (let i = 0; i < d.meses; i++) {
    const { ano, mes } = somarMeses(d.ano, d.mes, i);

    const doCadastro = d.recorrentes
      .filter(r => recorrenteValeNoMes(r, ano, mes))
      .reduce((s, r) => s + r.valor, 0);
    // Piso, não soma: as duas fontes descrevem o MESMO dinheiro, e somá-las
    // contaria a receita duas vezes.
    const media = d.receitaMedia ?? 0;
    const receitaPrevista = Math.max(doCadastro, media);
    const receitaEstimada = media > doCadastro;

    const contasFixas = d.contas
      .filter(c =>
        // Fatura de cartão fica de fora: esse dinheiro já aparece em parcelasCartao,
        // lançamento a lançamento. Somar os dois contaria a mesma compra duas vezes.
        c.tipo !== 'fatura_cartao'
        && c.valor_previsto != null
        && parcelaAtiva(c, ano, mes),
      )
      .reduce((s, c) => s + (c.valor_previsto ?? 0), 0)
      + (i === 0 ? d.contasForaDaAgendaNoPrimeiroMes ?? 0 : 0);

    const parcelasCartao = d.parcelasPorMes.get(chaveMes(ano, mes)) ?? 0;
    // No mês corrente a média é só uma expectativa: se já se gastou mais que ela,
    // o mês não fecha abaixo do que já saiu.
    const gastoVariavel = i === 0
      ? Math.max(d.gastoVariavel, d.jaGastoNoPrimeiroMes ?? 0)
      : d.gastoVariavel;

    resultado.push({
      ano,
      mes,
      receitaPrevista,
      receitaEstimada,
      contasFixas,
      parcelasCartao,
      gastoVariavel,
      sobra: receitaPrevista - contasFixas - parcelasCartao - gastoVariavel,
    });
  }

  return resultado;
}

/**
 * Média simples dos meses recebidos.
 *
 * Quem chama já deve ter filtrado para os meses em que o app tinha movimento:
 * mês anterior ao início do uso é ausência de dado e derrubaria a média, mas
 * um mês em uso sem nenhum gasto naquela linha é zero de verdade e precisa
 * entrar na conta. Essa distinção não dá para fazer aqui — daqui os dois
 * chegariam como o número 0.
 */
export function mediaMensal(valores: number[]): number {
  if (!valores.length) return 0;
  return valores.reduce((s, v) => s + v, 0) / valores.length;
}
