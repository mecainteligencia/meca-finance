const palavras = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/**
 * Item da lista cujo nome corresponde ao que a IA escreveu (categoria, cartão, membro).
 * Igual sem acento e maiúscula; senão, um nome contido no outro por palavras inteiras
 * ("Nubank" acha "Cartão Nubank"), e só se houver um candidato. "Casa" não vira
 * "Casamento" nem "Ana" vira "Mariana": sem certeza, devolve null e a pessoa escolhe.
 */
export function casarNome<T>(lista: T[], nome: string | null | undefined, nomeDe: (t: T) => string): T | null {
  const alvo = palavras(nome ?? '');
  if (!alvo.length) return null;
  const chave = alvo.join(' ');
  const exato = lista.find(t => palavras(nomeDe(t)).join(' ') === chave);
  if (exato) return exato;
  const contem = (a: string[], b: string[]) => b.every(p => a.includes(p));
  const parciais = lista.filter(t => {
    const p = palavras(nomeDe(t));
    return p.length > 0 && (contem(p, alvo) || contem(alvo, p));
  });
  return parciais.length === 1 ? parciais[0] : null;
}
