'use client';

import { useEffect } from 'react';
import { aplicarTema, temaSalvo } from '@/lib/tema';

// O script do <head> (layout.tsx) já pintou o tema certo antes da primeira
// pintura; aqui só se acerta a cor da barra do sistema, cuja meta tag o Next
// coloca depois do script.
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => aplicarTema(temaSalvo()), []);
  return <>{children}</>;
}
