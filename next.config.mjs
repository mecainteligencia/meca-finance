import { readFileSync } from 'node:fs';

// Versão exposta ao app: é comparada com a do repositório público para avisar
// que há atualização (src/lib/versao.ts).
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { NEXT_PUBLIC_VERSAO: version },
  eslint: {
    ignoreDuringBuilds: true,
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
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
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
