'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, CreditCard, TrendingUp, CalendarCheck,
  Settings, MessageCircle, ShoppingCart, MoreHorizontal, X, Target, PiggyBank,
} from 'lucide-react';

// Slots laterais (menores). Chat fica no centro (maior).
const esquerda = [
  { href: '/dashboard', icon: LayoutDashboard, label: 'Início' },
  { href: '/contas-a-pagar', icon: CalendarCheck, label: 'Contas' },
];
const direita = [
  { href: '/compras', icon: ShoppingCart, label: 'Compras' },
];

// Itens do menu "Mais".
const maisLinks = [
  { href: '/receitas', icon: TrendingUp, label: 'Receitas' },
  { href: '/cartoes', icon: CreditCard, label: 'Cartões' },
  { href: '/metas', icon: Target, label: 'Orçamento' },
  { href: '/objetivos', icon: PiggyBank, label: 'Objetivos' },
  { href: '/configuracoes', icon: Settings, label: 'Configurações' },
];

export default function MobileNav() {
  const pathname = usePathname();
  const [maisAberto, setMaisAberto] = useState(false);
  const maisAtivo = maisLinks.some((l) => pathname.startsWith(l.href));

  function SlotLateral({ href, icon: Icon, label }: { href: string; icon: typeof LayoutDashboard; label: string }) {
    const active = pathname.startsWith(href);
    return (
      <Link
        href={href}
        onClick={() => setMaisAberto(false)}
        className={`flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[56px] py-2
                    text-[11px] font-medium transition-colors
                    ${active ? '' : 'text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white'}`}
      >
        <span className={`p-1 rounded-lg transition-all ${active ? 'bg-primary shadow-[0_0_12px_rgb(var(--cor-primaria)/0.4)]' : ''}`}>
          <Icon size={18} className={active ? 'text-[#131316]' : ''} />
        </span>
        <span className={active ? 'text-zinc-900 dark:text-primary font-semibold' : ''}>{label}</span>
      </Link>
    );
  }

  return (
    <>
      {/* Sheet do menu "Mais" */}
      {maisAberto && (
        <div className="lg:hidden fixed inset-0 z-40" onClick={() => setMaisAberto(false)}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div
            className="absolute bottom-[calc(var(--nav-mobile)+8px)] right-3 left-3 card p-2 rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {maisLinks.map(({ href, icon: Icon, label }) => {
              const active = pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setMaisAberto(false)}
                  className={`flex items-center gap-3 px-3 py-3 rounded-xl transition-colors
                    ${active
                      ? 'bg-primary/15 text-zinc-900 dark:text-primary font-semibold'
                      : 'text-zinc-600 dark:text-[#B8B8B8] hover:bg-zinc-100 dark:hover:bg-white/5'}`}
                >
                  <Icon size={18} />
                  <span className="text-sm">{label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      <nav className="lg:hidden shrink-0 relative z-50
                      bg-white dark:bg-[#0E0E10]
                      border-t border-zinc-200/60 dark:border-white/5
                      pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-center">
          {/* Esquerda */}
          {esquerda.map((l) => <Fragment key={l.href}>{SlotLateral({ ...l })}</Fragment>)}

          {/* Centro: Chat (destacado, dentro da barra) */}
          <Link
            href="/chat"
            onClick={() => setMaisAberto(false)}
            aria-label="Chat"
            className="flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[56px] py-2 text-[11px] font-medium"
          >
            <span
              className={`w-8 h-8 rounded-full flex items-center justify-center bg-primary transition-all
                          ${pathname.startsWith('/chat')
                            ? 'shadow-[0_0_16px_rgb(var(--cor-primaria)/0.6)]'
                            : 'shadow-[0_2px_10px_rgb(var(--cor-primaria)/0.35)]'}`}
            >
              <MessageCircle size={17} className="text-[#131316]" />
            </span>
            <span className={`font-semibold ${
              pathname.startsWith('/chat') ? 'text-zinc-900 dark:text-primary' : 'text-zinc-500 dark:text-[#888]'
            }`}>
              Chat
            </span>
          </Link>

          {/* Direita */}
          {direita.map((l) => <Fragment key={l.href}>{SlotLateral({ ...l })}</Fragment>)}

          {/* Botão "Mais" */}
          <button
            onClick={() => setMaisAberto((v) => !v)}
            aria-label="Mais"
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[56px] py-2
                        text-[11px] font-medium transition-colors
                        ${maisAtivo || maisAberto ? '' : 'text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white'}`}
          >
            <span className={`p-1 rounded-lg transition-all ${(maisAtivo || maisAberto) ? 'bg-primary shadow-[0_0_12px_rgb(var(--cor-primaria)/0.4)]' : ''}`}>
              {maisAberto
                ? <X size={18} className={(maisAtivo || maisAberto) ? 'text-[#131316]' : ''} />
                : <MoreHorizontal size={18} className={maisAtivo ? 'text-[#131316]' : ''} />}
            </span>
            <span className={(maisAtivo || maisAberto) ? 'text-zinc-900 dark:text-primary font-semibold' : ''}>Mais</span>
          </button>
        </div>
      </nav>
    </>
  );
}
