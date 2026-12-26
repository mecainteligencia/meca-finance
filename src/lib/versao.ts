// Versões que o app compara para avisar quem instalou que há algo a atualizar.

/**
 * Versão do banco que este código espera. Suba junto com qualquer mudança no
 * schema.sql que o código passe a usar, e grave o mesmo número no fim do
 * schema.sql (chave `schema_versao`): é o que faz aparecer "rode o schema.sql".
 */
export const SCHEMA_VERSAO = 13;

/** Versão deste código, lida do package.json no build (next.config.mjs). */
export const VERSAO_APP = process.env.NEXT_PUBLIC_VERSAO ?? '0.0.0';

/** De onde vêm as atualizações: o repositório público que serve de modelo. */
export const REPO_PUBLICO = 'mecainteligencia/meca-finance';
export const LINK_ATUALIZAR = `https://github.com/${REPO_PUBLICO}#atualizar-para-uma-versão-mais-nova`;

/** true se a versão `a` (ex.: "1.10.0") for mais nova que `b`. */
export function versaoMaisNova(a: string, b: string): boolean {
  const pa = a.split('.').map(n => parseInt(n, 10) || 0);
  const pb = b.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const x = pa.at(i) ?? 0, y = pb.at(i) ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}
