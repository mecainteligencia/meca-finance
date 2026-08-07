'use client';

import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { format, parse, isValid, addMonths, addYears, startOfMonth, startOfWeek, addDays, isSameMonth, isSameDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface Props {
  /** 'yyyy-MM-dd' no modo date, 'yyyy-MM' no modo month. String vazia = sem data. */
  value: string;
  onChange: (v: string) => void;
  mode?: 'date' | 'month';
  className?: string;
  placeholder?: string;
}

const FMT = { date: 'yyyy-MM-dd', month: 'yyyy-MM' };
const SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

/**
 * Seletor de data do sistema. Substitui <input type="date">, cujo calendário
 * nativo ignora o tema da aplicação (fundo branco, ícone escuro no dark mode).
 */
export default function DateField({ value, onChange, mode = 'date', className = 'input', placeholder = 'Selecionar...' }: Props) {
  const [aberto, setAberto] = useState(false);
  const [cursor, setCursor] = useState(() => new Date());
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const botaoRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const selecionada = parse(value, FMT[mode], new Date());
  const temValor = value !== '' && isValid(selecionada);

  useEffect(() => {
    if (!aberto) return;
    setCursor(temValor ? selecionada : new Date());

    const r = botaoRef.current!.getBoundingClientRect();
    const altura = mode === 'date' ? 330 : 210;
    const abaixo = window.innerHeight - r.bottom > altura + 12;
    setPos({
      top: abaixo ? r.bottom + 6 : r.top - altura - 6,
      left: Math.min(Math.max(8, r.left), window.innerWidth - 288),
    });

    function clickFora(e: MouseEvent) {
      const alvo = e.target as Node;
      if (!popRef.current?.contains(alvo) && !botaoRef.current?.contains(alvo)) setAberto(false);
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
  }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps

  function selecionar(d: Date) {
    onChange(format(d, FMT[mode]));
    setAberto(false);
  }

  const rotulo = temValor
    ? format(selecionada, mode === 'date' ? 'dd/MM/yyyy' : "MMMM 'de' yyyy", { locale: ptBR })
    : placeholder;

  const hoje = new Date();
  const inicio = startOfWeek(startOfMonth(cursor));
  const dias = Array.from({ length: 42 }, (_, i) => addDays(inicio, i));
  const meses = Array.from({ length: 12 }, (_, i) => new Date(cursor.getFullYear(), i, 1));

  const navBtn = 'p-1.5 rounded-lg text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-900 dark:hover:text-white transition-colors';

  return (
    <>
      <button
        ref={botaoRef}
        type="button"
        onClick={() => setAberto(v => !v)}
        className={`${className} flex items-center justify-between gap-2 text-left ${temValor ? '' : 'text-zinc-400 dark:text-[#555]'}`}
      >
        <span className={mode === 'month' ? 'capitalize truncate' : 'truncate'}>{rotulo}</span>
        <Calendar size={15} className="shrink-0 text-zinc-400 dark:text-[#B8B8B8]" />
      </button>

      {aberto && createPortal(
        <div
          ref={popRef}
          style={{ top: pos.top, left: pos.left }}
          className="fixed z-[70] w-[280px] p-3 rounded-2xl animate-fade-in
                     border border-zinc-200 dark:border-white/10
                     bg-white dark:bg-[#1F2123]
                     shadow-xl shadow-black/10 dark:shadow-black/50"
        >
          {/* Cabeçalho */}
          <div className="flex items-center justify-between mb-2">
            <button type="button" className={navBtn} onClick={() => setCursor(c => mode === 'date' ? addMonths(c, -1) : addYears(c, -1))}>
              <ChevronLeft size={16} />
            </button>
            <span className="text-sm font-display font-semibold text-zinc-900 dark:text-white capitalize">
              {mode === 'date' ? format(cursor, "MMMM 'de' yyyy", { locale: ptBR }) : cursor.getFullYear()}
            </span>
            <button type="button" className={navBtn} onClick={() => setCursor(c => mode === 'date' ? addMonths(c, 1) : addYears(c, 1))}>
              <ChevronRight size={16} />
            </button>
          </div>

          {mode === 'date' ? (
            <>
              <div className="grid grid-cols-7 mb-1">
                {SEMANA.map((d, i) => (
                  <span key={i} className="text-[10px] font-semibold uppercase text-zinc-400 dark:text-[#666] text-center py-1">{d}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-0.5">
                {dias.map(d => {
                  const noMes = isSameMonth(d, cursor);
                  const sel = temValor && isSameDay(d, selecionada);
                  return (
                    <button
                      key={d.toISOString()}
                      type="button"
                      onClick={() => selecionar(d)}
                      className={`h-8 rounded-lg text-xs transition-colors ${
                        sel
                          ? 'bg-[#B5ED7A] text-[#131316] font-bold'
                          : isSameDay(d, hoje)
                            ? 'font-bold text-[#7BA84E] dark:text-[#B5ED7A] hover:bg-zinc-100 dark:hover:bg-white/5'
                            : noMes
                              ? 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5'
                              : 'text-zinc-300 dark:text-[#4A4A4A] hover:bg-zinc-100 dark:hover:bg-white/5'
                      }`}
                    >
                      {d.getDate()}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="grid grid-cols-3 gap-1">
              {meses.map(m => {
                const sel = temValor && isSameMonth(m, selecionada);
                return (
                  <button
                    key={m.getMonth()}
                    type="button"
                    onClick={() => selecionar(m)}
                    className={`py-2 rounded-lg text-xs capitalize transition-colors ${
                      sel
                        ? 'bg-[#B5ED7A] text-[#131316] font-bold'
                        : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5'
                    }`}
                  >
                    {format(m, 'MMM', { locale: ptBR })}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-end mt-2 pt-2 border-t border-zinc-100 dark:border-white/5">
            <button
              type="button"
              onClick={() => selecionar(hoje)}
              className="px-2 py-1 rounded-lg text-[11px] font-semibold text-[#7BA84E] dark:text-[#B5ED7A] hover:bg-[#B5ED7A]/10 transition-colors"
            >
              Hoje
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
