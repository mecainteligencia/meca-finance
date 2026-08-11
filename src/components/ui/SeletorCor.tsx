'use client';

import { useEffect, useRef, useState } from 'react';
import { Pencil, Check } from 'lucide-react';

/** Quatro cores de hues opostos — o suficiente para diferenciar no relance.
 *  Qualquer outra cor sai do lápis. */
const ATALHOS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444'];

/** Paleta do lápis: as mesmas 4 famílias mais tons intermediários. */
const PALETA = [
  '#3b82f6', '#0ea5e9', '#06b6d4', '#14b8a6',
  '#10b981', '#22c55e', '#84cc16', '#eab308',
  '#f59e0b', '#f97316', '#ef4444', '#ec4899',
  '#a855f7', '#6366f1', '#94a3b8', '#78716c',
];

/** Matiz → hex com saturação e luminosidade fixas. Cobre o arco-íris inteiro
 *  com um <input type="range">, sem canvas nem dependência de picker. */
function matizParaHex(h: number, s = 72, l = 55): string {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const canal = (n: number) => {
    const k = (n + h / 30) % 12;
    const v = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * v).toString(16).padStart(2, '0');
  };
  return `#${canal(0)}${canal(8)}${canal(4)}`;
}

/** Hex → matiz, para o slider abrir apontando para a cor que já está escolhida. */
function hexParaMatiz(hex: string): number {
  const casa = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!casa) return 0;
  const n = parseInt(casa[1], 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return 0;                       // cinza: matiz não existe, ancora no 0
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0)
          : max === g ? (b - r) / d + 2
          : (r - g) / d + 4;
  return Math.round(h * 60);
}

interface Props {
  valor: string;
  onChange: (hex: string) => void;
}

/**
 * Seletor de cor do sistema. Substitui o <input type="color">, que abre o
 * painel nativo do sistema operacional — branco, fora do tema e enorme.
 */
export default function SeletorCor({ valor, onChange }: Props) {
  const [aberto, setAberto] = useState(false);
  const [hex, setHex] = useState(valor);
  const ref = useRef<HTMLDivElement>(null);

  // O campo de texto acompanha a cor escolhida por fora (atalhos, edição de outra categoria).
  useEffect(() => { setHex(valor); }, [valor]);

  useEffect(() => {
    if (!aberto) return;
    function clickFora(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setAberto(false);
    }
    function esc(e: KeyboardEvent) { if (e.key === 'Escape') setAberto(false); }
    document.addEventListener('mousedown', clickFora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', clickFora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  function digitarHex(v: string) {
    const limpo = v.startsWith('#') ? v : `#${v}`;
    setHex(limpo);
    if (/^#[0-9a-fA-F]{6}$/.test(limpo)) onChange(limpo.toLowerCase());
  }

  const personalizada = !ATALHOS.includes(valor);

  return (
    <div ref={ref} className="relative inline-flex items-center gap-1.5">
      {ATALHOS.map(c => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          aria-label={`Cor ${c}`}
          className={`w-7 h-7 rounded-lg transition-transform ${
            valor === c ? 'ring-2 ring-offset-2 ring-zinc-900 dark:ring-white dark:ring-offset-[#18181B] scale-110' : 'hover:scale-105'
          }`}
          style={{ backgroundColor: c }}
        />
      ))}

      <button
        type="button"
        onClick={() => setAberto(v => !v)}
        title="Escolher outra cor"
        className={`w-7 h-7 rounded-lg flex items-center justify-center border transition-colors
          ${personalizada
            ? 'border-transparent ring-2 ring-offset-2 ring-zinc-900 dark:ring-white dark:ring-offset-[#18181B]'
            : 'border-zinc-300 dark:border-white/15 hover:border-zinc-400 dark:hover:border-white/30'}`}
        style={personalizada ? { backgroundColor: valor } : undefined}
      >
        <Pencil size={13} className={personalizada ? 'text-white mix-blend-difference' : 'text-zinc-500 dark:text-[#888]'} />
      </button>

      {aberto && (
        <div className="absolute left-0 top-full z-30 mt-2 w-64 p-3 rounded-xl space-y-3
                        border border-zinc-200 dark:border-white/10
                        bg-white dark:bg-[#1F2123]
                        shadow-xl shadow-black/10 dark:shadow-black/40 animate-fade-in">
          <div className="grid grid-cols-8 gap-1.5">
            {PALETA.map(c => (
              <button
                key={c}
                type="button"
                onClick={() => onChange(c)}
                aria-label={`Cor ${c}`}
                className="w-6 h-6 rounded-md flex items-center justify-center transition-transform hover:scale-110"
                style={{ backgroundColor: c }}
              >
                {valor === c && <Check size={12} className="text-white mix-blend-difference" strokeWidth={3} />}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-[#888] mb-1.5">
              Matiz
            </label>
            <input
              type="range"
              min={0}
              max={359}
              aria-label="Matiz"
              value={hexParaMatiz(valor)}
              onChange={e => onChange(matizParaHex(Number(e.target.value)))}
              className="w-full h-2 appearance-none rounded-full cursor-pointer accent-zinc-900 dark:accent-white"
              style={{
                background: 'linear-gradient(to right, #ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ef4444)',
              }}
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg shrink-0 border border-zinc-200 dark:border-white/10" style={{ backgroundColor: valor }} />
            <input
              value={hex}
              onChange={e => digitarHex(e.target.value)}
              maxLength={7}
              spellCheck={false}
              placeholder="#3b82f6"
              className="input flex-1 py-1.5 text-xs font-mono uppercase"
            />
          </div>
        </div>
      )}
    </div>
  );
}
