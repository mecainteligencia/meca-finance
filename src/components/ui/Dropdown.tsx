'use client';

import { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';

interface Option {
  value: string;
  label: string;
}

interface Props {
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  /** Rótulo da opção "todos" (value ''), exibido quando nada está selecionado. */
  placeholder: string;
  icon?: React.ReactNode;
}

/**
 * Dropdown padrão do sistema. Substitui <select> nativo nos filtros —
 * o popup nativo ignora o tema da aplicação (fundo branco no Windows claro).
 */
export default function Dropdown({ value, onChange, options, placeholder, icon }: Props) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    function clickFora(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setAberto(false);
    }
    function esc(e: KeyboardEvent) {
      if (e.key === 'Escape') setAberto(false);
    }
    document.addEventListener('mousedown', clickFora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', clickFora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  const atual = options.find(o => o.value === value);
  const ativo = !!value;

  function selecionar(v: string) {
    onChange(v);
    setAberto(false);
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setAberto(v => !v)}
        className={`flex items-center gap-1.5 pl-2.5 pr-2 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer
          bg-zinc-100 dark:bg-white/5
          hover:border-zinc-300 dark:hover:border-white/15
          ${ativo
            ? 'border-[#B5ED7A]/40 dark:border-[#B5ED7A]/30 text-zinc-900 dark:text-white'
            : 'border-zinc-200 dark:border-white/5 text-zinc-700 dark:text-zinc-300'}`}
      >
        {icon}
        <span>{atual?.label ?? placeholder}</span>
        <ChevronDown size={12} className={`text-zinc-400 dark:text-zinc-500 transition-transform ${aberto ? 'rotate-180' : ''}`} />
      </button>

      {aberto && (
        <div className="absolute z-30 mt-1.5 min-w-[190px] max-h-64 overflow-y-auto p-1 rounded-xl
                        border border-zinc-200 dark:border-white/10
                        bg-white dark:bg-[#1F2123]
                        shadow-xl shadow-black/10 dark:shadow-black/40 animate-fade-in">
          {[{ value: '', label: placeholder }, ...options].map(op => {
            const selecionado = op.value === value;
            return (
              <button
                key={op.value}
                onClick={() => selecionar(op.value)}
                className={`flex w-full items-center justify-between gap-3 px-3 py-2 rounded-lg text-xs text-left transition-colors
                  ${selecionado
                    ? 'bg-[#B5ED7A]/10 text-zinc-900 dark:text-white font-semibold'
                    : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5'}`}
              >
                <span className="truncate">{op.label}</span>
                {selecionado && <Check size={12} className="shrink-0 text-[#7BA84E] dark:text-[#B5ED7A]" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
