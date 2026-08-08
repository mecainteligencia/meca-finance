import type { Metadata, Viewport } from 'next';
import { Inter, Outfit, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import { InstallAppButton } from '@/components/InstallAppButton';
import { getGeneralConfig } from '@/lib/config';

/** Fundo do app (o mesmo do `body` em globals.css e do splash no manifest). */
const FUNDO = '#131316';

// O browser guarda o favicon por URL e não revalida quando ela não muda — trocar
// o logo não aparecia na aba. O `?v=` com a data do upload muda a URL a cada troca,
// que é o que faz o favicon novo ser buscado.
export async function generateMetadata(): Promise<Metadata> {
  const { iconeVersao } = await getGeneralConfig();
  const icone = iconeVersao ? `/api/app-icon?v=${iconeVersao}` : '/api/app-icon';

  return {
    title: 'Financeiro Familiar',
    description: 'Controle financeiro familiar inteligente',
    appleWebApp: {
      capable: true,
      statusBarStyle: 'black-translucent',
      title: 'Financeiro',
    },
    icons: {
      apple: icone,
      icon: icone,
    },
    // O Next só emite a variante `apple-`, que o Chrome marcou como depreciada.
    // A versão padronizada não tem atalho no objeto de metadata.
    other: { 'mobile-web-app-capable': 'yes' },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  // Mesma cor do fundo do app: a barra do sistema não pisca em outro tom na abertura.
  themeColor: FUNDO,
};

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-sans' });
const outfit = Outfit({ subsets: ['latin'], display: 'swap', variable: '--font-display' });
const jetbrains = JetBrains_Mono({ subsets: ['latin'], display: 'swap', variable: '--font-mono' });

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // O fundo inline pinta já nos primeiros bytes do HTML. Pela folha de estilo
    // ele só chegava depois do CSS baixar, e até lá a tela aparecia branca.
    <html
      lang="pt-BR"
      className={`dark ${inter.variable} ${outfit.variable} ${jetbrains.variable}`}
      style={{ backgroundColor: FUNDO }}
      suppressHydrationWarning
    >
      <head />
      <body style={{ backgroundColor: FUNDO }}>
        <ThemeProvider>{children}</ThemeProvider>
        <InstallAppButton />
      </body>
    </html>
  );
}
