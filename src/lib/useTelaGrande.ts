import { useSyncExternalStore } from 'react';

// Mesmo ponto de corte do `lg:` do Tailwind.
const CONSULTA = '(min-width: 1024px)';

function assinar(avisar: () => void) {
  const m = window.matchMedia(CONSULTA);
  m.addEventListener('change', avisar);
  return () => m.removeEventListener('change', avisar);
}

/**
 * true no computador, false no celular, null antes de saber (no servidor).
 * Para telas que montavam as duas versões e escondiam uma por CSS: a escondida
 * também buscava dados e desenhava tudo, pesando no celular.
 */
export function useTelaGrande(): boolean | null {
  return useSyncExternalStore(assinar, () => window.matchMedia(CONSULTA).matches, () => null);
}
