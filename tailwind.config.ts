import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      colors: {
        primary: '#B5ED7A',
        'primary-dark': '#131316',
        perito: {
          bg: '#131316',
          card: '#18181B',
          elevated: '#1F2123',
          deep: '#0E0E10',
          border: 'rgba(255,255,255,0.05)',
          lime: '#B5ED7A',
          'lime-dim': 'rgba(181,237,122,0.1)',
          text: '#B8B8B8',
          muted: '#888888',
        },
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
      backgroundImage: {
        'gradient-lime': 'linear-gradient(135deg, #B5ED7A, #8fd448)',
      },
    },
  },
  plugins: [],
};

export default config;
