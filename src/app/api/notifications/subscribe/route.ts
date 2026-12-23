import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/api-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import webpush from 'web-push';
import { getPushConfig } from '@/lib/push-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json();
    const { action, endpoint } = body;

    if (action === 'subscribe') {
      const sub = body.subscription;
      if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
        return NextResponse.json({ error: 'Assinatura inválida' }, { status: 400 });
      }
      const { error } = await supabaseAdmin.from('push_subscriptions').upsert(
        {
          endpoint: sub.endpoint,
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
          user_agent: body.user_agent ?? null,
          ativo: true,
        },
        { onConflict: 'endpoint' }
      );
      if (error) throw error;
      return NextResponse.json({ ok: true, ativo: true });
    }

    if (!endpoint) {
      return NextResponse.json({ error: 'endpoint obrigatório' }, { status: 400 });
    }

    if (action === 'set-ativo') {
      const ativo = body.ativo !== false;
      const { error } = await supabaseAdmin
        .from('push_subscriptions')
        .update({ ativo })
        .eq('endpoint', endpoint);
      if (error) throw error;
      return NextResponse.json({ ok: true, ativo });
    }

    if (action === 'status') {
      const { data } = await supabaseAdmin
        .from('push_subscriptions')
        .select('ativo')
        .eq('endpoint', endpoint)
        .maybeSingle();
      return NextResponse.json({ ok: true, ativo: data?.ativo ?? null });
    }

    // Só para este aparelho: confirma na hora que o push chega, sem esperar o horário do lembrete.
    if (action === 'test') {
      const { data: s } = await supabaseAdmin
        .from('push_subscriptions')
        .select('endpoint, p256dh, auth')
        .eq('endpoint', endpoint)
        .maybeSingle();
      if (!s) return NextResponse.json({ error: 'Aparelho não inscrito' }, { status: 404 });
      const cfg = await getPushConfig();
      webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title: 'Notificações ligadas', body: 'É assim que o aviso de conta a vencer vai chegar.', tag: 'teste', url: '/contas-a-pagar' }),
        { urgency: 'high', TTL: 600 }
      );
      return NextResponse.json({ ok: true });
    }

    if (action === 'unsubscribe') {
      const { error } = await supabaseAdmin
        .from('push_subscriptions')
        .delete()
        .eq('endpoint', endpoint);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'action inválida' }, { status: 400 });
  } catch (err) {
    console.error('Erro notifications/subscribe:', err);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
