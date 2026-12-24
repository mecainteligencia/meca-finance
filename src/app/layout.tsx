import type { Metadata, Viewport } from 'next';
import { Inter, Outfit, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import { InstallAppButton } from '@/components/InstallAppButton';
import { RaizValores } from '@/components/ValoresOcultos';
import { getGeneralConfig } from '@/lib/config';
import { SCRIPT_TEMA } from '@/lib/tema';
import { Intro, SCRIPT_INTRO } from '@/components/Intro';
import { TELAS_IPHONE } from '@/lib/telas-iphone';

/** Fundo do tema escuro padrão (o mesmo do `body` em globals.css e do splash no manifest). */
const FUNDO = '#131316';

// O browser guarda o favicon por URL e não revalida quando ela não muda — trocar
// o logo não aparecia na aba. O `?v=` com a data do upload muda a URL a cada troca,
// que é o que faz o favicon novo ser buscado.
export async function generateMetadata(): Promise<Metadata> {
  const { nomeSistema, iconeVersao } = await getGeneralConfig();
  const icone = iconeVersao ? `/api/app-icon?v=${iconeVersao}` : '/api/app-icon';

  return {
    // A aba e o nome no iPhone seguem o nome do sistema escolhido em Configurações.
    title: nomeSistema,
    description: 'Controle financeiro familiar inteligente',
    appleWebApp: {
      capable: true,
      statusBarStyle: 'black-translucent',
      title: nomeSistema,
      // Sem tela de abertura, o iPhone mostra branco enquanto recarrega o app que
      // ficou um tempo fechado (o sistema o tira da memória).
      startupImage: TELAS_IPHONE.map(([w, h, d]) => ({
        url: `/api/tela-abertura?w=${w * d}&h=${h * d}`,
        media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${d}) and (orientation: portrait)`,
      })),
    },
    icons: {
      apple: icone,
      icon: icone,
    },
    // O Next 15 trocou o `appleWebApp.capable` pela tag padronizada e parou de
    // emitir a `apple-`. Sem ela o iPhone ignora o `black-translucent` e a
    // abertura do app instalado pisca em branco antes da intro.
    other: { 'apple-mobile-web-app-capable': 'yes' },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  // Mesma cor do fundo do app: a barra do sistema não pisca em outro tom na abertura.
  themeColor: FUNDO,
  // Avisa o navegador antes do CSS: a tela em branco do carregamento e os
  // controles nativos (select, calendário, barra de rolagem) já saem escuros.
  colorScheme: 'dark',
};

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-sans' });
const outfit = Outfit({ subsets: ['latin'], display: 'swap', variable: '--font-display' });
// Sem preload: aparece só em chaves e códigos, não precisa atrasar a abertura de toda tela.
const jetbrains = JetBrains_Mono({ subsets: ['latin'], display: 'swap', variable: '--font-mono', preload: false });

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
      <head>
        {/* Aplica o tema escolhido neste aparelho antes da primeira pintura (src/lib/tema.ts). */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_INTRO }} />
      </head>
      {/* Sem fundo próprio: até o CSS chegar, aparece o do <html>, que o script acima já acertou. */}
      <body>
        <Intro />
        <ThemeProvider>
          <RaizValores>{children}</RaizValores>
        </ThemeProvider>
        <InstallAppButton />
      </body>
    </html>
  );
}
