// "Esconder valores" (ícone de olho): a escolha vale por aparelho, guardada no
// localStorage. formatarMoeda lê daqui, então quase todo valor do app obedece sem
// mudar o componente que o exibe.
//
// Lido já na carga do módulo: o servidor nunca desenha valores (o AuthGuard
// mostra o spinner no SSR), então não há divergência de hidratação.

const CHAVE = 'valores-ocultos';

let ocultos = typeof window !== 'undefined' && localStorage.getItem(CHAVE) === '1';
const ouvintes = new Set<() => void>();

export const MASCARA = '••••';

export function valoresOcultos(): boolean {
  return ocultos;
}

export function alternarValoresOcultos() {
  ocultos = !ocultos;
  localStorage.setItem(CHAVE, ocultos ? '1' : '0');
  ouvintes.forEach(f => f());
}

export function assinarValoresOcultos(f: () => void): () => void {
  ouvintes.add(f);
  return () => { ouvintes.delete(f); };
}
