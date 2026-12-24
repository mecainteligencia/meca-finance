import { format, addMonths, startOfMonth, getDate } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { valoresOcultos, MASCARA } from './valores-ocultos';

/** Date → YYYY-MM-DD pelo relógio local. toISOString() converte para UTC, e num fuso
 * à frente de UTC a meia-noite local cai no dia anterior. */
export const isoData = (d: Date) => format(d, 'yyyy-MM-dd');

/** Soma n meses a uma data ISO. O date-fns trava no fim do mês: 31/jan + 1 = 28/fev
 * (somar no construtor do Date transbordava para 03/mar e pulava fevereiro). */
export function addMonthsISO(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return isoData(addMonths(new Date(y, m - 1, d), n));
}

export function calcularDataFatura(dataTransacao: Date, diaFechamento: number): Date {
  const dia = getDate(dataTransacao);
  if (dia <= diaFechamento) {
    return startOfMonth(addMonths(dataTransacao, 1));
  }
  return startOfMonth(addMonths(dataTransacao, 2));
}

/**
 * Mês em que a despesa compete (regime de competência), no formato 'YYYY-MM'.
 * Parcelas compartilham a mesma data_transacao, então a parcela N compete N-1 meses
 * após a compra. Compra à vista (parcela_num nulo) compete no mês da própria compra.
 */
export function mesCompetencia(dataTransacao: string, parcelaNum?: number | null): string {
  const [ano, mes] = dataTransacao.split('-').map(Number);
  const total = (mes - 1) + ((parcelaNum ?? 1) - 1);
  return `${ano + Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/**
 * data_fatura de um lançamento. O mês corrigido à mão (`mesFatura`, "YYYY-MM") vence o
 * palpite do dia_fechamento: cartão que fecha em dia diferente a cada mês joga as compras
 * de borda na fatura errada, e corrigir na hora sai mais barato que cadastrar o fechamento
 * real de cada mês. Fora de cartão de crédito, é a própria data da transação.
 */
export function dataFaturaDe(
  dataTransacao: string,
  metodo?: { tipo: string; dia_fechamento?: number | null } | null,
  mesFatura?: string | null,
): string {
  if (!metodo || metodo.tipo !== 'cartao_credito') return dataTransacao;
  if (mesFatura) return `${mesFatura}-01`;
  if (!metodo.dia_fechamento) return dataTransacao;
  const [y, mo, d] = dataTransacao.split('-').map(Number);
  // Roda em render (o card do chat monta a proposta a partir da saída da IA): uma data
  // inesperada faria toISOString lançar RangeError e derrubar o componente em tela.
  if (!y || !mo || !d) return dataTransacao;
  return isoData(calcularDataFatura(new Date(y, mo - 1, d), metodo.dia_fechamento));
}

export function formatarMoeda(valor: number, semCentavos = false): string {
  if (valoresOcultos()) return `R$ ${MASCARA}`;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    ...(semCentavos && { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
  }).format(valor);
}

export function formatarData(data: string): string {
  const [year, month, day] = data.split('-').map(Number);
  const d = new Date(year, month - 1, day);
  return format(d, 'dd/MM/yyyy', { locale: ptBR });
}

export function nomeMes(mes: number, ano: number): string {
  const d = new Date(ano, mes - 1, 1);
  return format(d, 'MMMM yyyy', { locale: ptBR });
}

/** Rótulo curto para eixos de gráfico, ex.: "Jul". */
export function nomeMesCurto(mes: number, ano: number): string {
  const label = format(new Date(ano, mes - 1, 1), 'MMM', { locale: ptBR });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function isoMes(ano: number, mes: number): string {
  return `${ano}-${String(mes).padStart(2, '0')}`;
}

/**
 * Hoje (YYYY-MM-DD) no fuso de São Paulo. toISOString() dá a data em UTC, que
 * depois das 21h já é o dia seguinte: um gasto lançado à noite saía com data de amanhã.
 */
export function hojeISO(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

/**
 * Data YYYY-MM-DD que existe no calendário e cai na janela em volta de hoje.
 * Barra a data que a IA inventa ou lê errado ("2026-02-31", ano trocado).
 */
export function dataPlausivel(v: unknown, diasAntes = 400, diasDepois = 31): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [a, m, d] = v.split('-').map(Number);
  const t = Date.UTC(a, m - 1, d);
  if (new Date(t).getUTCDate() !== d || new Date(t).getUTCMonth() !== m - 1) return false;
  const [ha, hm, hd] = hojeISO().split('-').map(Number);
  const dias = (t - Date.UTC(ha, hm - 1, hd)) / 864e5;
  return dias >= -diasAntes && dias <= diasDepois;
}

/** Mês de hoje no fuso de São Paulo, como hojeISO: com o relógio do aparelho, uma
 * viagem ou um fuso errado abria o Painel no mês trocado perto da meia-noite. */
export function mesAtual(): { ano: number; mes: number } {
  const [ano, mes] = hojeISO().split('-').map(Number);
  return { ano, mes };
}

/** O trecho de contas_agendadas que define a janela de um parcelamento. */
export interface Parcelamento {
  ano_inicio: number;
  mes_inicio: number;
  total_parcelas: number | null;
}

// Mês absoluto: sem somar o ano, dezembro (12) e janeiro (1) ficam fora de
// ordem e um parcelamento nunca consegue atravessar a virada do ano.
const mesAbsoluto = (ano: number, mes: number) => ano * 12 + mes;

/** Vale do mês de início em diante; sem total_parcelas a conta repete todo mês. */
export function parcelaAtiva(c: Parcelamento, ano: number, mes: number): boolean {
  const inicio = mesAbsoluto(c.ano_inicio, c.mes_inicio);
  const atual = mesAbsoluto(ano, mes);
  return atual >= inicio && (!c.total_parcelas || atual < inicio + c.total_parcelas);
}

/** Parcelamento que já passou da última parcela naquele mês. */
export function parcelaEncerrada(c: Parcelamento, ano: number, mes: number): boolean {
  return !!c.total_parcelas && mesAbsoluto(ano, mes) >= mesAbsoluto(c.ano_inicio, c.mes_inicio) + c.total_parcelas;
}

/** Mês do primeiro vencimento a partir de hoje: se o dia já passou, o mês seguinte.
 * Conta nova começa aí, para não nascer "em atraso". */
export function primeiroVencimento(dia: number): { ano: number; mes: number } {
  const [ano, mes, hoje] = hojeISO().split('-').map(Number);
  if (dia >= hoje) return { ano, mes };
  return mes === 12 ? { ano: ano + 1, mes: 1 } : { ano, mes: mes + 1 };
}

/** "3/12x" para a parcela daquele mês, ou null se cair fora da janela. */
export function labelParcela(c: Parcelamento, ano: number, mes: number): string | null {
  if (!c.total_parcelas) return null;
  const n = mesAbsoluto(ano, mes) - mesAbsoluto(c.ano_inicio, c.mes_inicio) + 1;
  return n >= 1 && n <= c.total_parcelas ? `${n}/${c.total_parcelas}x` : null;
}
