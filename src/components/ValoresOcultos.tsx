'use client';

import { Fragment, useSyncExternalStore } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { valoresOcultos, alternarValoresOcultos, assinarValoresOcultos } from '@/lib/valores-ocultos';

function useValoresOcultos() {
  return useSyncExternalStore(assinarValoresOcultos, valoresOcultos, () => false);
}

/**
 * Os valores são formatados na hora do render, e os componentes não assinam a
 * escolha. Trocar a key remonta a árvore e redesenha tudo com a máscara nova.
 * Custa recarregar os dados da tela, aceitável para algo trocado raramente.
 */
export function RaizValores({ children }: { children: React.ReactNode }) {
  const ocultos = useValoresOcultos();
  return <Fragment key={ocultos ? 'ocultos' : 'visiveis'}>{children}</Fragment>;
}

export function BotaoOlho({ className = '', comTexto = false }: { className?: string; comTexto?: boolean }) {
  const ocultos = useValoresOcultos();
  const rotulo = ocultos ? 'Mostrar valores' : 'Esconder valores';
  const Icone = ocultos ? EyeOff : Eye;
  return (
    <button type="button" onClick={alternarValoresOcultos} title={rotulo} aria-label={rotulo} className={className}>
      <Icone size={comTexto ? 18 : 16} className="shrink-0" />
      {comTexto && <span>{rotulo}</span>}
    </button>
  );
}
