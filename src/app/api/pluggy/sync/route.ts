import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/api-auth';
import { getPushConfig } from '@/lib/push-config';
import { compararSegredo, UUID_RE } from '@/lib/pluggy';
import { sincronizarPluggy } from '@/lib/pluggy-sync';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  // Aceita tanto agendamento do Supabase (Bearer cron_secret) quanto clique no app (sessão autenticada).
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const pushCfg = await getPushConfig();
  const ehCron = !!token && pushCfg.cronSecrets.some(sec => compararSegredo(sec, token));

  if (!ehCron) {
    const auth = await requireAuth(req);
    if ('error' in auth) return auth.error;
  }

  try {
    const body = await req.json().catch(() => ({})) as {
      itemRowId?: string;
      contaRowId?: string;
    };

    if (body.itemRowId && !UUID_RE.test(body.itemRowId)) {
      return NextResponse.json({ error: 'itemRowId inválido.' }, { status: 400 });
    }
    if (body.contaRowId && !UUID_RE.test(body.contaRowId)) {
      return NextResponse.json({ error: 'contaRowId inválido.' }, { status: 400 });
    }

    const resumo = await sincronizarPluggy({
      itemRowId: body.itemRowId,
      contaRowId: body.contaRowId,
    });

    return NextResponse.json(resumo);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erro ao sincronizar com a Pluggy' },
      { status: 500 },
    );
  }
}
