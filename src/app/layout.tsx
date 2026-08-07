import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import { InstallAppButton } from '@/components/InstallAppButton';
import { getGeneralConfig } from '@/lib/config';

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
  themeColor: '#09090b',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className="dark" suppressHydrationWarning>
      <head />
      <body>
        <ThemeProvider>{children}</ThemeProvider>
        <InstallAppButton />
      </body>
    </html>
  );
}
