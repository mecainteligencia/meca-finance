import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  darkMode: 'class',
  future: {
    // hover só em aparelho com mouse. Na tela de toque o hover "grudava" depois
    // do toque, e o iPhone gastava o primeiro toque só para aplicá-lo.
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      colors: {
        // Vem das variáveis --cor-primaria* de globals.css: o tema troca a cor ali.
        primary: {
          DEFAULT: 'rgb(var(--cor-primaria) / <alpha-value>)',
          hover: 'rgb(var(--cor-primaria-hover) / <alpha-value>)',
          escura: 'rgb(var(--cor-primaria-escura) / <alpha-value>)',
        },
        'primary-dark': '#131316',
      },
      animation: {
        'fade-in': 'fadeIn 0.2s ease-out',
        'slide-up': 'slideUp 0.3s ease-out',
        'ping-slow': 'ping 2s cubic-bezier(0,0,0.2,1) infinite',
      },
      keyframes: {
        fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
        slideUp: { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
      },
    },
  },
  plugins: [],
};

export default config;
