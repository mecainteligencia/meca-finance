'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Send, Plus, Camera, ReceiptText, FileSpreadsheet } from 'lucide-react';

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onImagem?: (file: File) => void;
  onExtrato?: (file: File) => void;
  disabled?: boolean;
}

export default function ChatComposer({ value, onChange, onSend, onImagem, onExtrato, disabled }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const extratoRef = useRef<HTMLInputElement>(null);
  const [menuAberto, setMenuAberto] = useState(false);

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSend();
    }
  }

  function handleArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file && onImagem) onImagem(file);
    e.target.value = '';
  }

  function handleExtrato(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file && onExtrato) onExtrato(file);
    e.target.value = '';
  }

  return (
    <div className="border-t border-zinc-100 dark:border-white/[0.06] p-3">
      <input ref={fileRef} type="file" accept="image/*" onChange={handleArquivo} className="hidden" />
      <input ref={extratoRef} type="file" accept="image/*" onChange={handleExtrato} className="hidden" />

      <div className="flex gap-2 items-center">
        {/* Anexar — botão único com menu */}
        <div className="relative shrink-0">
          {menuAberto && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenuAberto(false)} />
              <div className="absolute bottom-full left-0 mb-2 z-20 w-56 rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1F2123] shadow-xl shadow-black/10 dark:shadow-black/40 p-1.5 animate-slide-up">
                <button
                  type="button"
                  onClick={() => { setMenuAberto(false); fileRef.current?.click(); }}
                  className="flex items-center gap-3 w-full text-left p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                >
                  <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary/10 text-primary shrink-0">
                    <Camera size={16} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium text-zinc-800 dark:text-white">Comprovante</span>
                    <span className="block text-[11px] text-zinc-400 dark:text-[#888]">Foto de 1 transação</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => { setMenuAberto(false); extratoRef.current?.click(); }}
                  className="flex items-center gap-3 w-full text-left p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                >
                  <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary/10 text-primary shrink-0">
                    <ReceiptText size={16} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium text-zinc-800 dark:text-white">Extrato</span>
                    <span className="block text-[11px] text-zinc-400 dark:text-[#888]">Foto de vários lançamentos</span>
                  </span>
                </button>
                <Link
                  href="/importar?tab=csv"
                  onClick={() => setMenuAberto(false)}
                  className="flex items-center gap-3 w-full text-left p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                >
                  <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary/10 text-primary shrink-0">
                    <FileSpreadsheet size={16} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium text-zinc-800 dark:text-white">Arquivo CSV</span>
                    <span className="block text-[11px] text-zinc-400 dark:text-[#888]">Abre o importador</span>
                  </span>
                </Link>
              </div>
            </>
          )}
          <button
            type="button"
            onClick={() => setMenuAberto(v => !v)}
            disabled={disabled}
            aria-label="Anexar comprovante ou extrato"
            className={`flex items-center justify-center w-10 h-10 rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed shrink-0 ${
              menuAberto
                ? 'bg-primary text-[#131316] rotate-45'
                : 'text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5'
            }`}
          >
            <Plus size={18} />
          </button>
        </div>

        <input
          type="text"
          value={value}
          onChange={e => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ex.: gastei 45 no mercado hoje"
          disabled={disabled}
          className="flex-1 min-w-0 text-sm px-4 py-2.5 rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#18181B] text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#666] outline-none focus:border-primary/50 focus:bg-white dark:focus:bg-[#1c1c1f] transition-colors disabled:opacity-50"
        />

        <button
          onClick={onSend}
          disabled={!value.trim() || disabled}
          aria-label="Enviar"
          className="flex items-center justify-center w-10 h-10 rounded-xl text-[#131316] disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-95 shrink-0"
          style={{ background: 'linear-gradient(135deg, rgb(var(--cor-primaria)), color-mix(in srgb, rgb(var(--cor-primaria)), rgb(var(--cor-primaria-escura))))' }}
        >
          <Send size={16} />
        </button>
      </div>
    </div>
  );
}
