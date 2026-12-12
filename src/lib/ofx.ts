// Leitor de extrato OFX (o formato que todo banco brasileiro exporta).
//
// Devolve as mesmas linhas que o leitor de CSV, com as colunas Data, Descrição e
// Valor: o resto da importação (categorias, duplicatas, transferências) não
// precisa saber de onde veio o arquivo. Cobre as duas variantes do OFX:
//   - 1.x (SGML): tags de valor sem fechamento, "<TRNAMT>-50.00" numa linha só;
//   - 2.x (XML): tudo fechado, "<TRNAMT>-50.00</TRNAMT>".

import { CAMPO_FITID } from './csvImport';

export const COLUNAS_OFX = { data: 'Data', descricao: 'Descrição', valor: 'Valor' } as const;

export function pareceOfx(nomeArquivo: string, inicio: string): boolean {
  return /\.ofx$/i.test(nomeArquivo) || /OFXHEADER|<OFX>/i.test(inicio.slice(0, 2000));
}

/**
 * Bancos brasileiros costumam gravar o OFX 1.x em Windows-1252 e declarar isso
 * no cabeçalho (CHARSET:1252). Lido como UTF-8, "Pão de Açúcar" vira lixo.
 */
export function decodificarOfx(bytes: ArrayBuffer): string {
  const cabecalho = new TextDecoder('latin1').decode(bytes.slice(0, 1000));
  const latin = /CHARSET:\s*(1252|ISO-?8859-?1)|encoding="(windows-1252|iso-8859-1)"/i.test(cabecalho);
  return new TextDecoder(latin ? 'windows-1252' : 'utf-8').decode(bytes);
}

/** Valor de uma tag folha dentro de um bloco, nas duas variantes. */
function campo(bloco: string, tag: string): string {
  const m = bloco.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i'));
  return m ? m[1].trim() : '';
}

/** "20260715120000[-3:BRT]" → "2026-07-15". */
function dataOfx(raw: string): string {
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

/** Entidades que o OFX 2.x (XML) usa dentro do texto. */
function textoOfx(s: string): string {
  return s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export function lerOfx(texto: string): {
  headers: string[];
  linhas: Record<string, string>[];
  /** Saldo informado pelo banco no fim do extrato (LEDGERBAL), se houver. */
  saldo: { valor: string; data: string } | null;
} {
  const linhas: Record<string, string>[] = [];
  for (const m of texto.matchAll(/<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi)) {
    const bloco = m[1];
    const data = dataOfx(campo(bloco, 'DTPOSTED'));
    const valor = campo(bloco, 'TRNAMT');
    // MEMO costuma trazer a descrição completa; alguns bancos só preenchem NAME.
    const descricao = textoOfx(campo(bloco, 'MEMO') || campo(bloco, 'NAME'));
    if (!data || !valor || !descricao) continue;
    linhas.push({
      [COLUNAS_OFX.data]: data,
      [COLUNAS_OFX.descricao]: descricao,
      [COLUNAS_OFX.valor]: valor,
      [CAMPO_FITID]: campo(bloco, 'FITID'),
    });
  }
  // Há banco que repete o mesmo FITID em transações diferentes: aí ele não
  // identifica nada e é descartado, e a linha cai na comparação normal.
  const vezes = new Map<string, number>();
  for (const l of linhas) vezes.set(l[CAMPO_FITID], (vezes.get(l[CAMPO_FITID]) ?? 0) + 1);
  for (const l of linhas) if (vezes.get(l[CAMPO_FITID])! > 1) l[CAMPO_FITID] = '';

  const ledger = texto.match(/<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>|<\/CCSTMTRS>)/i);
  const saldo = ledger && campo(ledger[1], 'BALAMT')
    ? { valor: campo(ledger[1], 'BALAMT'), data: dataOfx(campo(ledger[1], 'DTASOF')) }
    : null;

  return { headers: [COLUNAS_OFX.data, COLUNAS_OFX.descricao, COLUNAS_OFX.valor], linhas, saldo };
}
