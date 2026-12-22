import { NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import path from 'path';
import { supabaseAdmin } from '@/lib/supabase-admin';

// Sem isso, o Next.js otimiza esta rota como estática em build time e
// congela a resposta (foto ou fallback) para sempre, ignorando trocas de logo.
export const dynamic = 'force-dynamic';

/** PNG, JPEG ou WebP pelos bytes iniciais; qualquer outra coisa cai no ícone padrão. */
function tipoImagem(b: Buffer): string | null {
  if (b.subarray(0, 4).toString('hex') === '89504e47') return 'image/png';
  if (b.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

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

  // O tipo sai dos bytes, nunca do prefixo gravado: um "data:text/html" ou um SVG
  // com script seria servido como página no domínio do app, sem login.
  const base64 = data?.valor?.match(/^data:[^;]+;base64,(.+)$/)?.[1];
  const bytes = base64 ? Buffer.from(base64, 'base64') : null;
  const tipo = bytes && tipoImagem(bytes);
  if (bytes && tipo) {
    return new NextResponse(bytes, {
      headers: {
        'Content-Type': tipo,
        'Content-Security-Policy': "default-src 'none'",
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
