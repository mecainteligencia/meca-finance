'use client';

import type { ReactNode } from 'react';
import type { AutorChat } from '@/types';

interface Props {
  autor: AutorChat;
  conteudo: string;
  children?: ReactNode;   // cartão de proposta embutido
}

export default function MessageBubble({ autor, conteudo, children }: Props) {
  const ehUsuario = autor === 'user';
  return (
    <div className={`flex animate-slide-up ${ehUsuario ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] space-y-2 ${ehUsuario ? '' : 'w-full'}`}>
        {conteudo && (
          <div
            className={`text-sm leading-relaxed whitespace-pre-wrap ${
              ehUsuario
                ? 'text-[#131316] rounded-2xl rounded-br-md px-4 py-2.5 shadow-sm shadow-primary/20'
                : 'bg-zinc-100 dark:bg-white/[0.06] text-zinc-800 dark:text-[#D4D4D4] rounded-2xl rounded-bl-md px-4 py-2.5'
            }`}
            style={ehUsuario ? { background: 'linear-gradient(135deg, rgb(var(--cor-primaria)), color-mix(in srgb, rgb(var(--cor-primaria)), rgb(var(--cor-primaria-escura))))' } : {}}
          >
            {conteudo}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
