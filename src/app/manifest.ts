import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { getGeneralConfig } from '@/lib/config';

// Mesmo motivo do /api/app-icon: sem isso o manifest fica congelado no build.
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  // `dynamic`/`revalidate` sozinhos não bastam para este arquivo especial do
  // Next.js — ler headers() força a renderização por request.
  await headers();
  const { nomeSistema, iconeAppBase64, iconeVersao } = await getGeneralConfig();
  const mimeType = iconeAppBase64.match(/^data:([^;]+);base64,/)?.[1] ?? 'image/png';
  // Um app já instalado guarda o bitmap baixado na instalação e só rebaixa quando
  // a URL do ícone muda. Sem o `?v=`, trocar o logo nunca chega em quem já instalou.
  const icone = iconeVersao ? `/api/app-icon?v=${iconeVersao}` : '/api/app-icon';

  return {
    name: nomeSistema,
    short_name: nomeSistema,
    description: 'Controle financeiro familiar inteligente',
    // Direto no destino: com '/' toda abertura gastava um redirecionamento
    // no servidor antes de mostrar qualquer coisa.
    start_url: '/dashboard',
    display: 'standalone',
    // Cor do splash do Android. Tem que ser a mesma do fundo do app, senão a
    // transição do splash para a tela pisca.
    background_color: '#131316',
    theme_color: '#131316',
    orientation: 'portrait-primary',
    // Aparecem ao segurar o ícone do app (Android e computador; o iPhone ignora).
    // "Compartilhar" no app do banco → Financeiro → o comprovante é lido pela foto.
    // Recebido pelo service worker (public/sw.js). Só o Android oferece isso.
    // O tipo do Next 14 para share_target não conhece `params.files` (da especificação
    // Web Share Target nível 2, que o Chrome do Android usa); daí o cast.
    share_target: {
      action: '/compartilhar',
      method: 'post',
      enctype: 'multipart/form-data',
      params: { files: [{ name: 'comprovante', accept: ['image/*'] }] },
    } as unknown as MetadataRoute.Manifest['share_target'],
    shortcuts: [
      { name: 'Novo gasto', short_name: 'Novo gasto', url: '/dashboard?novo=1' },
      { name: 'Foto do comprovante', short_name: 'Foto', url: '/importar?tab=imagem' },
    ],
    // `maskable` = a imagem ocupa o tile inteiro. Só com `any`, o Android desenha
    // o ícone reduzido sobre um fundo branco, mesmo já sendo quadrado.
    icons: [
      { src: icone, sizes: '512x512', type: mimeType, purpose: 'any' },
      { src: icone, sizes: '512x512', type: mimeType, purpose: 'maskable' },
    ],
  };
}
