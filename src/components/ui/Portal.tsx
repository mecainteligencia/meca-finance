'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Renderiza os filhos no <body>, fora de qualquer contexto de empilhamento
 * da página (ex.: o <main> com `z-10` no layout das telas, src/app/(app)/layout.tsx). Garante que overlays e
 * modais fiquem acima da navegação inferior.
 */
export default function Portal({ children }: { children: React.ReactNode }) {
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);
  if (!montado) return null;
  return createPortal(children, document.body);
}
