// Tema de cores, escolhido por aparelho (localStorage) em Configurações > Personalização.
// As cores ficam em globals.css; aqui só se marca o <html> com o tema escolhido.

export const TEMAS = [
  { id: 'escuro', nome: 'Escuro', fundo: '#131316', escuro: true, destaque: '#B5ED7A' },
  { id: 'lilas', nome: 'Escuro lilás', fundo: '#131316', escuro: true, destaque: '#C4B5FD' },
  { id: 'claro', nome: 'Claro', fundo: '#F4F4F5', escuro: false, destaque: '#4D9A1F' },
] as const;

export type Tema = (typeof TEMAS)[number]['id'];

const CHAVE = 'tema';

export function temaSalvo(): Tema {
  try {
    const t = localStorage.getItem(CHAVE);
    return TEMAS.some(x => x.id === t) ? (t as Tema) : 'escuro';
  } catch {
    return 'escuro';
  }
}

/** Marca o <html>: classe dark do Tailwind, data-tema das cores e a cor da barra do sistema. */
function marcar(id: string) {
  const t = TEMAS.find(x => x.id === id) ?? TEMAS[0];
  const html = document.documentElement;
  html.dataset.tema = t.id;
  html.classList.toggle('dark', t.escuro);
  html.style.backgroundColor = t.fundo;
  html.style.colorScheme = t.escuro ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.fundo);
}

export function aplicarTema(id: Tema) {
  try { localStorage.setItem(CHAVE, id); } catch { /* modo privado: vale só nesta visita */ }
  marcar(id);
}

/**
 * Roda no <head>, antes da primeira pintura: sem isso, quem escolheu o claro
 * veria a tela escura piscar a cada abertura. Repete `marcar` em JS puro: a
 * função compilada não serve aqui, o minificador troca os nomes dentro dela.
 * A cor da barra do sistema fica com o ThemeProvider (a meta ainda não existe aqui).
 */
const FUNDO_ESCURO = Object.fromEntries(TEMAS.map(t => [t.id, [t.fundo, t.escuro]]));
export const SCRIPT_TEMA = `(function(){try{var T=${JSON.stringify(FUNDO_ESCURO)},id=localStorage.getItem('${CHAVE}'),t=T[id]?id:'escuro',h=document.documentElement;h.dataset.tema=t;h.classList.toggle('dark',T[t][1]);h.style.backgroundColor=T[t][0];h.style.colorScheme=T[t][1]?'dark':'light'}catch(e){}})()`;
