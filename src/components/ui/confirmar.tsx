'use client';

import { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { AlertTriangle } from 'lucide-react';

interface Opcoes {
  titulo?: string;
  rotulo?: string;
  rotuloCancelar?: string;
  /** Ação destrutiva — botão vermelho. Padrão: true. */
  perigo?: boolean;
}

/**
 * Confirmação no padrão visual do sistema. Substitui o confirm() nativo, que
 * é desenhado pelo navegador e ignora o tema da aplicação.
 * Uso: `if (!await confirmar('Excluir esta receita?')) return;`
 */
export function confirmar(mensagem: string, opcoes: Opcoes = {}): Promise<boolean> {
  return new Promise(resolve => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    root.render(
      <Dialogo
        mensagem={mensagem}
        {...opcoes}
        onResolver={r => {
          resolve(r);
          setTimeout(() => { root.unmount(); host.remove(); }); // fora do ciclo de render do próprio root
        }}
      />
    );
  });
}

function Dialogo({ mensagem, titulo = 'Confirmar', rotulo = 'Confirmar', rotuloCancelar = 'Cancelar', perigo = true, onResolver }: Opcoes & {
  mensagem: string;
  onResolver: (r: boolean) => void;
}) {
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    okRef.current?.focus();
    function tecla(e: KeyboardEvent) {
      if (e.key === 'Escape') onResolver(false);
    }
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [onResolver]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
      onMouseDown={e => { if (e.target === e.currentTarget) onResolver(false); }}
    >
      <div className="card-glass w-full max-w-sm p-5 animate-slide-up">
        <div className="flex items-start gap-3">
          <span className={`flex items-center justify-center w-9 h-9 shrink-0 rounded-xl ${
            perigo ? 'bg-rose-500/10 text-rose-500' : 'bg-[#B5ED7A]/10 text-[#7BA84E] dark:text-[#B5ED7A]'
          }`}>
            <AlertTriangle size={18} />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-display font-semibold text-zinc-900 dark:text-white">{titulo}</h3>
            <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-[#B8B8B8] whitespace-pre-line">{mensagem}</p>
          </div>
        </div>

        <div className="flex gap-2 mt-5">
          <button
            type="button"
            onClick={() => onResolver(false)}
            className="flex-1 py-2.5 rounded-full text-sm font-medium border border-zinc-200 dark:border-white/10
                       text-zinc-600 dark:text-[#B8B8B8] hover:bg-zinc-100 dark:hover:bg-white/5
                       transition-colors active:scale-95"
          >
            {rotuloCancelar}
          </button>
          <button
            ref={okRef}
            type="button"
            onClick={() => onResolver(true)}
            className={`flex-1 py-2.5 rounded-full text-sm font-bold transition-all active:scale-95
              focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-transparent ${
              perigo
                ? 'bg-rose-500 hover:bg-rose-600 text-white focus:ring-rose-500/40'
                : 'bg-[#B5ED7A] hover:bg-[#c5f58a] text-[#131316] focus:ring-[#B5ED7A]/40'
            }`}
          >
            {rotulo}
          </button>
        </div>
      </div>
    </div>
  );
}
