import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/api-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { criarLogin } from '@/lib/acessos';

/**
 * Pessoas com acesso (Configurações > Segurança). Só para quem já entrou:
 * listar quem tem login, dar acesso a mais alguém, trocar a senha de alguém
 * (é assim que se recupera uma senha esquecida, já que o app não manda e-mail)
 * e tirar o acesso. O último login não pode ser apagado.
 */

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;
  const { data } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 50 });
  return NextResponse.json({
    pessoas: (data?.users ?? []).map(u => ({ id: u.id, email: u.email, ultimoAcesso: u.last_sign_in_at })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;
  const { email, senha } = await req.json();
  const erro = await criarLogin(email ?? '', senha ?? '');
  return erro ? NextResponse.json({ error: erro }, { status: 400 }) : NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;
  const { id, senha } = await req.json();
  const { error } = await supabaseAdmin.auth.admin.updateUserById(id, { password: senha });
  if (error) {
    return NextResponse.json({
      error: error.code === 'weak_password' ? 'Senha fraca: use pelo menos 8 caracteres, com letras e números.' : 'Não foi possível trocar a senha agora.',
    }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;
  const { id } = await req.json();
  const { data } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 2 });
  if ((data?.users.length ?? 0) < 2) {
    return NextResponse.json({ error: 'Esse é o único login do app: sem ele, ninguém entra.' }, { status: 400 });
  }
  const { error } = await supabaseAdmin.auth.admin.deleteUser(id);
  return error ? NextResponse.json({ error: 'Não foi possível tirar o acesso agora.' }, { status: 400 }) : NextResponse.json({ ok: true });
}
