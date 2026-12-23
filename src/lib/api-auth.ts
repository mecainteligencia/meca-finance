import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

/**
 * Verifica autenticação em rotas de API server-side.
 * O client envia o token via header Authorization: Bearer <access_token>.
 * Retorna { error: NextResponse } se não autenticado, ou { ok: true } se válido.
 */
export async function requireAuth(
  req: NextRequest
): Promise<{ error: NextResponse } | { ok: true }> {
  const authHeader = req.headers.get('Authorization');
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return {
      error: NextResponse.json({ error: 'Não autorizado' }, { status: 401 }),
    };
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!
  );

  const { data: { user }, error } = await supabase.auth.getUser(token);

  if (error || !user) {
    return {
      error: NextResponse.json({ error: 'Sessão inválida' }, { status: 401 }),
    };
  }

  // Verificação em duas etapas ativa: só a senha não basta. O token já foi
  // validado pelo getUser acima, então ler o nível (aal) dele é seguro.
  if (user.factors?.some(f => f.status === 'verified')) {
    const { aal } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    if (aal !== 'aal2') {
      return {
        error: NextResponse.json({ error: 'Falta o código da verificação em duas etapas' }, { status: 401 }),
      };
    }
  }

  return { ok: true };
}
