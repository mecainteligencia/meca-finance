import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/api-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { autenticarPluggy, type PluggyPerfil } from '@/lib/pluggy';
import { getPluggyConfig, salvarPluggyCredenciais, type PluggyCredenciais } from '@/lib/pluggy-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function resumirPerfil(p: PluggyCredenciais) {
  return {
    clientId: p.clientId,
    temSecret: !!p.clientSecret,
    temWebhookSecret: !!p.webhookSecret,
    viaEnv: p.viaEnv,
    webhookViaEnv: p.webhookViaEnv,
  };
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const [cfg, { data: itens, error: errItens }, { data: contas, error: errContas }] = await Promise.all([
      getPluggyConfig(),
      supabaseAdmin.from('pluggy_itens').select('*').order('created_at', { ascending: true }),
      supabaseAdmin.from('pluggy_contas').select('*').order('created_at', { ascending: true }),
    ]);

    const base = {
      syncAuto: cfg.syncAuto,
      principal: resumirPerfil(cfg.principal),
      secundario: resumirPerfil(cfg.secundario),
    };

    if (errItens?.code === '42P01' || errContas?.code === '42P01') {
      return NextResponse.json({
        schemaDesatualizado: true,
        ...base,
        itens: [],
        contas: [],
      });
    }

    return NextResponse.json({
      schemaDesatualizado: false,
      ...base,
      itens: itens ?? [],
      contas: contas ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erro ao carregar configuração da Pluggy' },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json() as {
      perfil?: PluggyPerfil;
      clientId?: string;
      clientSecret?: string;
      webhookSecret?: string;
      limparWebhookSecret?: boolean;
      syncAuto?: boolean;
      testar?: boolean;
    };

    const perfil: PluggyPerfil = body.perfil === 'secundario' ? 'secundario' : 'principal';

    await salvarPluggyCredenciais({
      perfil,
      clientId: body.clientId,
      clientSecret: body.clientSecret,
      webhookSecret: body.webhookSecret,
      limparWebhookSecret: body.limparWebhookSecret,
      syncAuto: body.syncAuto,
    });

    if (body.testar) {
      const cfg = await getPluggyConfig();
      const cred = cfg[perfil];
      if (!cred.clientId || !cred.clientSecret) {
        return NextResponse.json(
          { ok: false, error: 'Informe o Client ID e o Client Secret antes de testar.' },
          { status: 400 },
        );
      }
      try {
        await autenticarPluggy(cred.clientId, cred.clientSecret, true);
        return NextResponse.json({ ok: true, mensagem: 'Conexão com a Pluggy autenticada com sucesso!' });
      } catch (err) {
        return NextResponse.json(
          { ok: false, error: err instanceof Error ? err.message : 'Falha na autenticação com a Pluggy.' },
          { status: 400 },
        );
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erro ao salvar configuração' },
      { status: 500 },
    );
  }
}
