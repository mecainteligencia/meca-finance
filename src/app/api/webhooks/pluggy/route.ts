import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { validarAssinaturaWebhook, type PluggyPerfil, type PluggyWebhookPayload } from '@/lib/pluggy';
import { getPluggyConfig } from '@/lib/pluggy-config';
import { sincronizarPluggy } from '@/lib/pluggy-sync';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// item/*: sincroniza o item inteiro (traz saldo). transactions/*: só a conta do
// evento, para caber nos 10 s que a Pluggy espera antes de reenviar.
const EVENTOS_ITEM = new Set(['item/updated', 'item/created']);
const EVENTOS_CONTA = new Set(['transactions/created', 'transactions/updated']);

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const sigHeader = req.headers.get('x-pluggy-signature');

  let payload: PluggyWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as PluggyWebhookPayload;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const cfg = await getPluggyConfig();
  const candidatos: { perfil: PluggyPerfil; clientId: string; webhookSecret: string }[] = (
    [
      { perfil: 'principal' as const, clientId: cfg.principal.clientId, webhookSecret: cfg.principal.webhookSecret },
      { perfil: 'secundario' as const, clientId: cfg.secundario.clientId, webhookSecret: cfg.secundario.webhookSecret },
    ]
  ).filter(p => !!p.webhookSecret);

  if (candidatos.length === 0) {
    return NextResponse.json({ error: 'Webhook Secret não configurado' }, { status: 401 });
  }

  // Confere assinatura HMAC + clientId (quando presente) e identifica o titular autenticado.
  const perfilValido = candidatos.find(p => {
    if (payload.clientId && p.clientId && payload.clientId !== p.clientId) return false;
    return validarAssinaturaWebhook(rawBody, sigHeader, p.webhookSecret);
  });

  if (!perfilValido) {
    return NextResponse.json({ error: 'Assinatura inválida' }, { status: 401 });
  }

  if (!payload.itemId) {
    return NextResponse.json({ ok: true, ignorado: 'sem-itemId' });
  }

  if (payload.event === 'item/error' || payload.event === 'item/login_failed') {
    await supabaseAdmin
      .from('pluggy_itens')
      .update({
        status: 'LOGIN_ERROR',
        ultimo_erro: [payload.error?.code, payload.error?.message].filter(Boolean).join(': ')
          || `Evento ${payload.event} — renove o consentimento no Meu Pluggy.`,
      })
      .eq('pluggy_item_id', payload.itemId)
      .eq('perfil', perfilValido.perfil);
    return NextResponse.json({ ok: true, evento: payload.event });
  }

  if (payload.event === 'transactions/deleted' && payload.transactionIds?.length) {
    // Só apaga o que veio da Pluggy, e só das contas deste item/titular. Se o banco
    // recriar o lançamento, ele volta com ID novo pelo transactions/created.
    const { data: item } = await supabaseAdmin
      .from('pluggy_itens')
      .select('id')
      .eq('pluggy_item_id', payload.itemId)
      .eq('perfil', perfilValido.perfil)
      .maybeSingle();
    if (!item) return NextResponse.json({ ok: true, ignorado: 'item-desconhecido' });
    const { data: contas } = await supabaseAdmin
      .from('pluggy_contas')
      .select('metodo_pagamento_id')
      .eq('item_id', item.id)
      .not('metodo_pagamento_id', 'is', null);
    const { count } = await supabaseAdmin
      .from('transacoes')
      .delete({ count: 'exact' })
      .eq('origem_importacao', 'pluggy')
      .in('metodo_pagamento_id', (contas ?? []).map(c => c.metodo_pagamento_id as string))
      .in('fitid', payload.transactionIds.map(id => `pluggy:${id}`));
    return NextResponse.json({ ok: true, evento: payload.event, removidas: count ?? 0 });
  }

  if (EVENTOS_ITEM.has(payload.event) || EVENTOS_CONTA.has(payload.event)) {
    // Escopo restrito ao titular cuja assinatura validou e sem IA para responder <10s.
    const resumo = await sincronizarPluggy({
      pluggyItemId: payload.itemId,
      pluggyAccountId: EVENTOS_CONTA.has(payload.event) ? payload.accountId : undefined,
      perfil: perfilValido.perfil,
      usarIA: false,
    });
    return NextResponse.json({ ok: true, evento: payload.event, ...resumo });
  }

  return NextResponse.json({ ok: true, ignorado: payload.event });
}
