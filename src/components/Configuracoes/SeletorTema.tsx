'use client';

import { useEffect, useState } from 'react';
import { Check, Palette } from 'lucide-react';
import { TEMAS, aplicarTema, temaSalvo, type Tema } from '@/lib/tema';

export default function SeletorTema() {
  // Lido depois de montar: no servidor não existe localStorage.
  const [tema, setTema] = useState<Tema | null>(null);
  useEffect(() => setTema(temaSalvo()), []);

  function escolher(id: Tema) {
    aplicarTema(id);
    setTema(id);
  }

  return (
    <div className="card p-6 space-y-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15">
          <Palette className="h-5 w-5 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="font-display font-semibold text-zinc-900 dark:text-zinc-100">Tema deste aparelho</h2>
          <p className="text-sm text-zinc-600 dark:text-[#B8B8B8] mt-0.5">
            Vale só neste celular ou computador. Cada pessoa da família pode usar o seu.
          </p>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {TEMAS.map(t => {
          const ativo = tema === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => escolher(t.id)}
              aria-pressed={ativo}
              className={`rounded-xl border-2 p-1.5 text-left transition-colors ${
                ativo ? 'border-primary' : 'border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20'
              }`}
            >
              {/* Miniatura do tema: fundo, um cartão e o botão na cor de destaque. */}
              <div className="relative h-16 rounded-lg border border-black/10 p-2" style={{ background: t.fundo }}>
                <div className="h-2 w-3/4 rounded-full" style={{ background: t.escuro ? '#3f3f46' : '#d4d4d8' }} />
                <div className="mt-1.5 h-2 w-1/2 rounded-full" style={{ background: t.escuro ? '#3f3f46' : '#d4d4d8' }} />
                <div className="absolute bottom-2 right-2 h-4 w-8 rounded-md" style={{ background: t.destaque }} />
                {ativo && (
                  <span className="absolute left-2 bottom-2 flex h-4 w-4 items-center justify-center rounded-full" style={{ background: t.destaque }}>
                    <Check size={11} strokeWidth={3} className="text-[#131316]" />
                  </span>
                )}
              </div>
              <p className={`mt-1.5 px-0.5 text-xs sm:text-sm ${ativo ? 'font-semibold text-zinc-900 dark:text-white' : 'text-zinc-600 dark:text-[#B8B8B8]'}`}>
                {t.nome}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
