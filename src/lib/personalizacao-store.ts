export interface PersonalizacaoValores {
  nomeSistema: string;
  nomePessoa1: string;
  nomePessoa2: string;
  iconeAppBase64: string;
}

/** Disparado sempre que o cache é atualizado, para instâncias já montadas (ex.: a Sidebar de PersonalizacaoForm) se atualizarem sem precisar remontar. */
export const PERSONALIZACAO_EVENT = 'personalizacao:updated';

/**
 * Cache em memória (módulo), não em storage persistente.
 * A Sidebar remonta a cada navegação entre páginas (cada page.tsx chama AppLayout
 * diretamente, não há layout.tsx compartilhado) — sem isso, ela reconsultaria o
 * Supabase a cada clique no menu, incluindo o base64 do logo.
 */
let cache: PersonalizacaoValores | null = null;

export function getPersonalizacaoCache(): PersonalizacaoValores | null {
  return cache;
}

export function setPersonalizacaoCache(valores: PersonalizacaoValores): void {
  cache = valores;
  window.dispatchEvent(new CustomEvent<PersonalizacaoValores>(PERSONALIZACAO_EVENT, { detail: valores }));
}
