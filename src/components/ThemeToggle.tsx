'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from './ThemeProvider';

export function ThemeToggle({ collapsed }: { collapsed?: boolean }) {
  const { theme, toggle } = useTheme();

  return (
    <button
      onClick={toggle}
      title={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
      className={`flex items-center gap-3 rounded-xl text-sm font-medium
                  text-zinc-500 dark:text-[#888]
                  hover:text-zinc-900 dark:hover:text-white
                  hover:bg-zinc-100 dark:hover:bg-white/[0.04]
                  transition-all duration-150 py-2.5
                  ${collapsed ? 'justify-center px-0 w-full' : 'px-3 w-full'}`}
    >
      {theme === 'dark'
        ? <Sun size={18} className="shrink-0" />
        : <Moon size={18} className="shrink-0" />}
      {!collapsed && (
        <span>{theme === 'dark' ? 'Modo claro' : 'Modo escuro'}</span>
      )}
    </button>
  );
}
