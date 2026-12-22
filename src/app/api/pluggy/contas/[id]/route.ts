import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/api-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { UUID_RE } from '@/lib/pluggy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: 'ID de conta inválido.' }, { status: 400 });
  }

  try {
    const body = await req.json() as {
      metodo_pagamento_id?: string | null;
      criado_por?: string;
      sincronizar_desde?: string;
      ativo?: boolean;
    };

    const patch: Record<string, unknown> = {};
    if ('metodo_pagamento_id' in body) {
      if (body.metodo_pagamento_id) {
        if (!UUID_RE.test(body.metodo_pagamento_id)) {
          return NextResponse.json({ error: 'Método de pagamento inválido.' }, { status: 400 });
        }
        patch.metodo_pagamento_id = body.metodo_pagamento_id;
      } else {
        patch.metodo_pagamento_id = null;
      }
    }
    if (typeof body.criado_por === 'string' && body.criado_por.trim()) {
      patch.criado_por = body.criado_por.trim();
    }
    if (typeof body.sincronizar_desde === 'string') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.sincronizar_desde)) {
        return NextResponse.json({ error: 'Data inicial inválida (use YYYY-MM-DD).' }, { status: 400 });
      }
      patch.sincronizar_desde = body.sincronizar_desde;
      // Ao mudar a data inicial, limpa o cursor para reprocessar a partir da nova data.
      patch.cursor_data = null;
    }
    if (typeof body.ativo === 'boolean') {
      patch.ativo = body.ativo;
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'Nenhum campo válido para atualizar.' }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin
      .from('pluggy_contas')
      .update(patch)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ conta: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erro ao atualizar conta' },
      { status: 500 },
    );
  }
}
