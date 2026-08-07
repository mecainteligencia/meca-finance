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
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const { data: { user }, error } = await supabase.auth.getUser(token);

  if (error || !user) {
    return {
      error: NextResponse.json({ error: 'Sessão inválida' }, { status: 401 }),
    };
  }

  return { ok: true };
}
