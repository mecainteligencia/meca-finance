import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/api-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { hojeISO } from '@/lib/dateUtils';
import { autenticarPluggy, buscarItem, listarContas, type PluggyAccountType, type PluggyPerfil } from '@/lib/pluggy';
import { getPluggyCredenciais } from '@/lib/pluggy-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const body = await req.json() as {
      pluggyItemId?: string;
      apelido?: string;
      perfil?: PluggyPerfil;
      criadoPor?: string;
    };

    const pluggyItemId = (body.pluggyItemId ?? '').trim();
    if (!pluggyItemId || !/^[0-9a-f-]{16,64}$/i.test(pluggyItemId)) {
      return NextResponse.json(
        { error: 'Item ID inválido. Copie o Item ID completo na tela Demo da Pluggy.' },
        { status: 400 },
      );
    }

    const perfil: PluggyPerfil = body.perfil === 'secundario' ? 'secundario' : 'principal';
    const cred = await getPluggyCredenciais(perfil);
    if (!cred.clientId || !cred.clientSecret) {
      return NextResponse.json(
        { error: 'Salve o Client ID e o Client Secret antes de adicionar um banco.' },
        { status: 400 },
      );
    }

    const apiKey = await autenticarPluggy(cred.clientId, cred.clientSecret);
    const [pluggyItem, pluggyAccounts] = await Promise.all([
      buscarItem(apiKey, pluggyItemId),
      listarContas(apiKey, pluggyItemId),
    ]);

    const apelido = (body.apelido ?? '').trim() || pluggyItem.connector?.name || 'Banco Open Finance';

    const { data: itemRow, error: errItem } = await supabaseAdmin
      .from('pluggy_itens')
      .upsert(
        {
          pluggy_item_id: pluggyItemId,
          apelido,
          perfil,
          status: pluggyItem.status || 'UPDATED',
          ultimo_erro: pluggyItem.error?.message || null,
          consentimento_expira_em: pluggyItem.consentExpiresAt || null,
          ativo: true,
        },
        { onConflict: 'pluggy_item_id' },
      )
      .select()
      .single();

    if (errItem || !itemRow) {
      return NextResponse.json({ error: errItem?.message || 'Erro ao salvar item' }, { status: 500 });
    }

    const hoje = hojeISO();
    const criadoPor = (body.criadoPor ?? '').trim() || 'Usuário';
    const contasElegiveis = pluggyAccounts.filter(a => a.type === 'BANK' || a.type === 'CREDIT');

    if (contasElegiveis.length > 0) {
      const novasContas = contasElegiveis.map(a => ({
        item_id: itemRow.id,
        pluggy_account_id: a.id,
        pluggy_type: a.type as PluggyAccountType,
        pluggy_nome: a.marketingName || a.name || a.type,
        criado_por: criadoPor,
        sincronizar_desde: hoje,
      }));
      await supabaseAdmin
        .from('pluggy_contas')
        .upsert(novasContas, { onConflict: 'pluggy_account_id', ignoreDuplicates: true });
    }

    const { data: contas } = await supabaseAdmin
      .from('pluggy_contas')
      .select('*')
      .eq('item_id', itemRow.id)
      .order('created_at', { ascending: true });

    return NextResponse.json({ item: itemRow, contas: contas ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Não foi possível validar esse Item ID na Pluggy.' },
      { status: 400 },
    );
  }
}
