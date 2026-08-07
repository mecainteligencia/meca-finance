import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { getGeneralConfig } from '@/lib/config';

// Mesmo motivo do /api/app-icon: sem isso o manifest fica congelado no build.
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  // `dynamic`/`revalidate` sozinhos não bastam para este arquivo especial do
  // Next.js — ler headers() força a renderização por request.
  headers();
  const { nomeSistema, iconeAppBase64, iconeVersao } = await getGeneralConfig();
  const mimeType = iconeAppBase64.match(/^data:([^;]+);base64,/)?.[1] ?? 'image/png';
  // Um app já instalado guarda o bitmap baixado na instalação e só rebaixa quando
  // a URL do ícone muda. Sem o `?v=`, trocar o logo nunca chega em quem já instalou.
  const icone = iconeVersao ? `/api/app-icon?v=${iconeVersao}` : '/api/app-icon';

  return {
    name: nomeSistema,
    short_name: nomeSistema,
    description: 'Controle financeiro familiar inteligente',
    start_url: '/',
    display: 'standalone',
    background_color: '#09090b',
    theme_color: '#84cc16',
    orientation: 'portrait-primary',
    // `maskable` = a imagem ocupa o tile inteiro. Só com `any`, o Android desenha
    // o ícone reduzido sobre um fundo branco, mesmo já sendo quadrado.
    icons: [
      { src: icone, sizes: '512x512', type: mimeType, purpose: 'any' },
      { src: icone, sizes: '512x512', type: mimeType, purpose: 'maskable' },
    ],
  };
}
