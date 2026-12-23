import { readFileSync } from 'node:fs';

// Versão exposta ao app: é comparada com a do repositório público para avisar
// que há atualização (src/lib/versao.ts).
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// O que a página pode carregar e para onde pode mandar dados. O ganho principal está
// em connect-src e img-src: mesmo que um script injetado rode, não consegue enviar a
// sessão nem os dados para outro site. 'unsafe-inline' em script-src porque o App
// Router injeta scripts inline em toda página (tirá-lo exige nonce e página dinâmica).
// O GitHub é a checagem de versão nova (AvisosSistema).
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // A conversão de foto HEIC do iPhone (heic-to, em src/lib/imagem.ts) roda num worker criado de um blob.
  "worker-src 'self' blob:",
  `connect-src 'self' ${supabase} ${supabase.replace(/^https/, 'wss')} https://raw.githubusercontent.com`,
  "object-src 'none'",
  "base-uri 'self'",
  `form-action 'self' ${supabase}`,
  "frame-ancestors 'none'",
  'report-uri /api/csp-report',
].join('; ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { NEXT_PUBLIC_VERSAO: version },
  eslint: {
    ignoreDuringBuilds: true,
  },
  // O app não usa next/image: desligar o otimizador fecha o /_next/image, alvo dos
  // avisos críticos do Next 14, sem mudar nada na tela.
  images: { unoptimized: true },
  // A raiz vai para o painel já no servidor. Feito como página (redirect() em
  // src/app/page.tsx), o Next a pré-gerava como estática e a servia com 307 sem
  // Location: o navegador mostrava a página de erro do Next, que redirecionava por
  // JavaScript — um passo a mais na abertura do app instalado (que abre em /) e
  // sem a intro, porque essa página não tem o layout.
  async redirects() {
    return [{ source: '/', destination: '/dashboard', permanent: false }];
  },
  // Descoberta do login do conector MCP (src/app/api/mcp). As IAs procuram estes
  // endereços fixos na raiz do domínio; o segundo atende clientes da versão antiga do protocolo.
  async rewrites() {
    return [
      { source: '/.well-known/oauth-protected-resource/:caminho*', destination: '/api/mcp/metadados' },
      {
        source: '/.well-known/oauth-authorization-server/:caminho*',
        destination: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/.well-known/oauth-authorization-server/auth/v1`,
      },
    ];
  },
  async headers() {
    return [
      {
        // Nenhum outro site abre o app dentro de um quadro: sem isso, uma página
        // poderia esconder a tela de autorização do conector e induzir o clique em Permitir.
        source: '/:caminho*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          // Bloqueia e continua avisando em /api/csp-report. Em dez/2026, o teste só
          // em modo relatório acusou apenas fontes do Google injetadas por algo do
          // próprio aparelho, nada do app.
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        source: '/manifest.json',
        headers: [
          { key: 'Content-Type', value: 'application/manifest+json' },
        ],
      },
    ];
  },
};

export default nextConfig;
