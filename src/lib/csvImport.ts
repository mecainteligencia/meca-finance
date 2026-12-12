import Papa from 'papaparse';
import { detectarNaoConta } from './contasInternas';

export interface LinhaCsvCrua {
  [coluna: string]: string;
}

export interface MapeamentoColunas {
  data: string;        // nome da coluna de data
  descricao: string;   // nome da coluna de descrição
  valor: string;       // nome da coluna de valor
  parcela?: string;    // nome da coluna de parcela (opcional)
}

/** Campo da linha crua com o código da transação no banco (FITID do OFX). Fica fora das colunas mapeáveis. */
export const CAMPO_FITID = '__fitid';

export interface LinhaImportada {
  // dados normalizados
  dataTransacao: string;   // YYYY-MM-DD
  descricao: string;       // sem marcação de parcela (exibição e DB)
  descricaoNorm: string;   // normalizada (matching de regras)
  valor: number;           // negativo = despesa, positivo = receita
  // controle
  fingerprint: string;     // base sem ordinal (usa descricao original c/ X/Y para dedup único)
  hash: string;            // fingerprint#ordinal — identificador único
  ordinal: number;
  duplicada: boolean;      // já existe no banco
  fitid: string | null;    // código da transação no banco (OFX); null em CSV
  // movimentação que não conta no total: transferência entre contas próprias
  // ou pagamento de fatura de cartão (o gasto já foi lançado na fatura). null = conta normal.
  naoConta: 'transferencia' | 'fatura' | null;
  // categorização (preenchido depois)
  categoriaId: string | null;
  origemReceita: string | null;  // para entradas (valor >= 0)
  origemCategoria: 'regra' | 'manual' | 'ia' | 'nenhuma';
  incluir: boolean;        // será inserida?
  // parcelas (detectadas automaticamente)
  parcelaNum?: number | null;
  parcelaTotal?: number | null;
}

// ------------------------------------------------------------
// Normalização de texto (remove acentos, caixa, espaços extras)
// ------------------------------------------------------------
export function normalizarTexto(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// ------------------------------------------------------------
// Parse de valores monetários BR e US
// "1.234,56" / "1234.56" / "-R$ 50,00" / "(50,00)"
// ------------------------------------------------------------
export function parseValor(raw: string): number {
  if (!raw) return NaN;
  let s = raw.trim();

  // parênteses = negativo (padrão contábil)
  const negativoParenteses = /^\(.*\)$/.test(s);
  if (negativoParenteses) s = s.replace(/[()]/g, '');

  const negativoSinal = s.includes('-');

  // remove tudo que não for dígito, vírgula ou ponto
  s = s.replace(/[^\d.,]/g, '');

  if (s.includes(',') && s.includes('.')) {
    // o último separador é o decimal
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.'); // formato BR
    } else {
      s = s.replace(/,/g, ''); // formato US
    }
  } else if (s.includes(',')) {
    s = s.replace(',', '.'); // só vírgula = decimal BR
  }

  let num = parseFloat(s);
  if (isNaN(num)) return NaN;
  if ((negativoSinal || negativoParenteses) && num > 0) num = -num;
  return num;
}

// ------------------------------------------------------------
// Parse de datas em múltiplos formatos → YYYY-MM-DD
// "01/02/2025" (BR dd/mm), "2025-02-01", "01-02-2025"
// ------------------------------------------------------------
export function parseData(raw: string): string | null {
  if (!raw) return null;
  const s = raw.trim();

  // ISO já pronto
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  // dd/mm/yyyy ou dd-mm-yyyy
  const br = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (br) {
    let [, d, m, y] = br;
    if (y.length === 2) y = `20${y}`;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  return null;
}

// ------------------------------------------------------------
// Faz parse de valor de coluna parcela dedicada.
// Suporta "2 de 3", "2 de 10" (BR) e "2/3", "02/12" (embutido).
// Retorna null se não for parcela válida (ex: "-", "de 1", vazio).
// ------------------------------------------------------------
export function parseParcela(raw: string): { num: number; total: number } | null {
  if (!raw || raw.trim() === '-' || raw.trim() === '') return null;

  // "X de Y" — formato da fatura deste banco
  const deMatch = raw.match(/(\d+)\s+de\s+(\d+)/i);
  if (deMatch) {
    const num = parseInt(deMatch[1], 10);
    const total = parseInt(deMatch[2], 10);
    if (num >= 1 && total >= 2 && num <= total && total <= 72) return { num, total };
    return null;
  }

  // "X/Y" — formato embutido na coluna parcela
  const slashMatch = raw.match(/^(\d{1,3})\/(\d{1,3})$/);
  if (slashMatch) {
    const num = parseInt(slashMatch[1], 10);
    const total = parseInt(slashMatch[2], 10);
    if (num >= 1 && total >= 2 && num <= total && total <= 72) return { num, total };
    return null;
  }

  return null;
}

// ------------------------------------------------------------
// Detecta padrão de parcela no FINAL da descrição: "AMAZON 02/12", "LOJA 3/6"
// Usado como fallback quando não há coluna parcela mapeada.
// Retorna null se não for parcela ou se os números não fizerem sentido.
// ------------------------------------------------------------
export function detectarParcela(descricao: string): { num: number; total: number; descricaoBase: string } | null {
  const match = descricao.match(/\s+(\d{1,3})\/(\d{1,3})\s*$/);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  const total = parseInt(match[2], 10);
  if (num < 1 || total < 2 || num > total || total > 72) return null;
  return { num, total, descricaoBase: descricao.slice(0, match.index!).trim() };
}

// ------------------------------------------------------------
// Lê o CSV bruto e retorna cabeçalhos + linhas
// Detecta separador automaticamente (vírgula ou ponto-e-vírgula)
// ------------------------------------------------------------
export function lerCsv(texto: string): { headers: string[]; linhas: LinhaCsvCrua[] } {
  const parsed = Papa.parse<LinhaCsvCrua>(texto, {
    header: true,
    skipEmptyLines: true,
    transformHeader: h => h.trim(),
  });

  const headers = parsed.meta.fields ?? [];
  const linhas = (parsed.data ?? []).filter(l =>
    Object.values(l).some(v => v && v.trim())
  );

  return { headers, linhas };
}

// ------------------------------------------------------------
// Tenta adivinhar o mapeamento de colunas pelos nomes
// ------------------------------------------------------------
export function detectarMapeamento(headers: string[]): Partial<MapeamentoColunas> {
  const m: Partial<MapeamentoColunas> = {};
  for (const h of headers) {
    const n = normalizarTexto(h);
    if (!m.data && /(data|date|dia)/.test(n)) m.data = h;
    if (!m.descricao && /(desc|hist|lancamento|estabelec|titulo|memo|detalhe)/.test(n)) m.descricao = h;
    if (!m.valor && /(valor|amount|montante|quantia|debito|credito|brl|r\$)/.test(n)) m.valor = h;
    if (!m.parcela && /^(parcela|installment|parc)$/.test(n)) m.parcela = h;
  }
  return m;
}

// Palavras de extrato que não dizem onde foi o gasto.
const RUIDO = new Set([
  'pix', 'ted', 'doc', 'compra', 'compras', 'pagamento', 'pagto', 'pag', 'transferencia', 'transf',
  'enviado', 'enviada', 'recebido', 'recebida', 'para', 'debito', 'credito', 'cartao', 'parcela',
  'ltda', 'eireli', 'comercio', 'servicos', 'brasil', 'com', 'dos', 'das',
]);

function palavrasDoLugar(s: string): string[] {
  return normalizarTexto(s).replace(/[^a-z0-9]+/g, ' ').split(' ')
    .filter(p => p.length >= 3 && !/^\d+$/.test(p) && !RUIDO.has(p));
}

/**
 * Dois nomes parecem do mesmo lugar? Sem IA: alguma palavra em comum, ou uma
 * dentro da outra ("UBER *TRIP" e "Uber"; "RAIADROGASIL SA" e "Droga Raia").
 * Só serve de reforço para valor e data que já batem.
 */
export function nomeParecido(a: string, b: string): boolean {
  const pa = palavrasDoLugar(a), pb = palavrasDoLugar(b);
  return pa.some(x => pb.some(y => x === y
    || (x.length >= 4 && y.includes(x))
    || (y.length >= 4 && x.includes(y))));
}

// ------------------------------------------------------------
// Transforma linhas cruas em linhas importadas, com fingerprint,
// ordinal e marcação de duplicata.
//
// `hashesExistentes` deve conter TODOS os hash_importacao já no banco.
// O ordinal garante que N transações idênticas no mesmo arquivo gerem
// N hashes distintos (#1, #2...), e re-importar o mesmo arquivo gere os
// mesmos hashes → tudo ignorado (idempotente).
// ------------------------------------------------------------
export function processarLinhas(
  linhas: LinhaCsvCrua[],
  mapa: MapeamentoColunas,
  metodoPagamentoId: string,
  hashesExistentes: Set<string>,
  termosTransferencia: string[] = [],
  fitidsExistentes: Set<string> = new Set(),
): { resultado: LinhaImportada[]; erros: number } {
  const contador: Record<string, number> = {};
  const resultado: LinhaImportada[] = [];
  let erros = 0;

  for (const linha of linhas) {
    const dataTransacao = parseData(linha[mapa.data] ?? '');
    const valor = parseValor(linha[mapa.valor] ?? '');
    const descricaoRaw = (linha[mapa.descricao] ?? '').trim();

    if (!dataTransacao || isNaN(valor) || !descricaoRaw) {
      erros++;
      continue;
    }

    // Detecta parcela: coluna dedicada tem prioridade; fallback = padrão X/Y no final da descrição
    let parcelaNum: number | null = null;
    let parcelaTotal: number | null = null;
    let descricao = descricaoRaw;

    if (mapa.parcela && linha[mapa.parcela] !== undefined) {
      // Coluna parcela mapeada ("2 de 3", "2/3") — descrição fica intacta
      const p = parseParcela(linha[mapa.parcela]);
      if (p) { parcelaNum = p.num; parcelaTotal = p.total; }
    } else {
      // Fallback: detecta X/Y embutido na descrição e remove ("AMAZON 02/12" → "AMAZON")
      const p = detectarParcela(descricaoRaw);
      if (p) { parcelaNum = p.num; parcelaTotal = p.total; descricao = p.descricaoBase; }
    }

    const descricaoNorm = normalizarTexto(descricao);
    // fingerprint usa descricao original (com X/Y se houver) para hash único por parcela
    const descricaoNormOriginal = normalizarTexto(descricaoRaw);
    const centavos = Math.round(valor * 100);
    const fingerprint = `${dataTransacao}|${centavos}|${descricaoNormOriginal}|${metodoPagamentoId}`;

    contador[fingerprint] = (contador[fingerprint] ?? 0) + 1;
    const ordinal = contador[fingerprint];
    const hash = `${fingerprint}#${ordinal}`;
    const fitid = linha[CAMPO_FITID] || null;
    const duplicada = hashesExistentes.has(hash) || (!!fitid && fitidsExistentes.has(fitid));
    // Movimentação que não conta no total (não duplica): transferência entre contas
    // próprias, ou pagamento de fatura (o gasto já foi lançado item a item na fatura).
    const naoConta = detectarNaoConta(descricaoNormOriginal, termosTransferencia);

    resultado.push({
      dataTransacao,
      descricao,
      descricaoNorm,
      valor,
      fingerprint,
      hash,
      ordinal,
      duplicada,
      fitid,
      naoConta,
      categoriaId: null,
      origemReceita: null,
      origemCategoria: 'nenhuma',
      incluir: !duplicada && !naoConta,
      parcelaNum,
      parcelaTotal,
    });
  }

  return { resultado, erros };
}
