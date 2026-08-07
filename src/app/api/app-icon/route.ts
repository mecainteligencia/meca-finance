import { NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import path from 'path';
import { supabaseAdmin } from '@/lib/supabase-admin';

// Sem isso, o Next.js otimiza esta rota como estática em build time e
// congela a resposta (foto ou fallback) para sempre, ignorando trocas de logo.
export const dynamic = 'force-dynamic';

/**
 * Serve o logo customizado (favicon + ícone de instalação do PWA) a partir do
 * base64 salvo em configuracoes.icone_app_base64. Sem logo customizado, cai
 * no ícone estático padrão. Cache curto: reflete uma troca de logo em minutos,
 * sem bater no banco a cada carregamento de página.
 */
export async function GET() {
  const { data } = await supabaseAdmin
    .from('configuracoes')
    .select('valor')
    .eq('chave', 'icone_app_base64')
    .maybeSingle();

  const match = data?.valor?.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    const [, mimeType, base64] = match;
    return new NextResponse(Buffer.from(base64, 'base64'), {
      headers: {
        'Content-Type': mimeType,
        'Cache-Control': 'public, max-age=300',
      },
    });
  }

  const fallback = await readFile(path.join(process.cwd(), 'public/icons/icon-512x512.png'));
  return new NextResponse(fallback, {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
