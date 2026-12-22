import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import webpush from 'web-push';
import { requireAuth } from '@/lib/api-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Segredos que o navegador não lê (schema.sql bloqueia para a role authenticated):
 * a chave da IA só é gravada daqui, e as chaves de push e o segredo do cron nascem
 * aqui. Assim um script injetado na página não leva nenhum deles.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  const { data } = await supabaseAdmin
    .from('configuracoes').select('valor').eq('chave', 'ai_api_key').maybeSingle();
  return NextResponse.json({ temChaveIA: !!data?.valor || !!process.env.AI_API_KEY });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  const { acao, valor } = await req.json().catch(() => ({}));
  const agora = new Date().toISOString();

  if (acao === 'chave-ia' && typeof valor === 'string') {
    // Vazio remove a chave: as funções de IA desligam e o resto do app segue.
    const { error } = await supabaseAdmin.from('configuracoes')
      .upsert({ chave: 'ai_api_key', valor: valor.trim(), updated_at: agora }, { onConflict: 'chave' });
    return error
      ? NextResponse.json({ error: 'Não foi possível salvar a chave.' }, { status: 500 })
      : NextResponse.json({ ok: true });
  }

  if (acao === 'chaves-push') {
    // Só cria o que falta: trocar as chaves desligaria os aparelhos já inscritos.
    const { data } = await supabaseAdmin
      .from('configuracoes').select('chave, valor').in('chave', ['vapid_public_key', 'cron_secret']);
    const cfg = Object.fromEntries((data ?? []).map(r => [r.chave, r.valor]));
    const linhas: { chave: string; valor: string; updated_at: string }[] = [];
    if (!cfg.vapid_public_key) {
      const par = webpush.generateVAPIDKeys();
      linhas.push(
        { chave: 'vapid_public_key', valor: par.publicKey, updated_at: agora },
        { chave: 'vapid_private_key', valor: par.privateKey, updated_at: agora },
      );
    }
    if (!cfg.cron_secret) linhas.push({ chave: 'cron_secret', valor: randomBytes(32).toString('hex'), updated_at: agora });
    if (!linhas.length) return NextResponse.json({ ok: true });
    const { error } = await supabaseAdmin.from('configuracoes').upsert(linhas, { onConflict: 'chave' });
    return error
      ? NextResponse.json({ error: 'Não foi possível gerar as chaves.' }, { status: 500 })
      : NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Ação inválida' }, { status: 400 });
}
