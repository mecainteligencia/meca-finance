import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { criarLogin } from '@/lib/acessos';

/**
 * Configuração inicial (tela /instalacao): cria o primeiro login de um app
 * recém-instalado. Só funciona enquanto não existe nenhum login e até 1 hora
 * depois da publicação (schema.sql grava instalacao_aberta_em a cada publicação
 * sem login). Fora disso, nada é criado: o prazo encurta a chance de um estranho
 * que ache o endereço chegar antes do dono. O cadastro pela API do Supabase fica
 * fechado pela trava do banco (so_contas_do_app); logins novos depois disso são
 * criados por quem já entrou, em Configurações > Segurança.
 */

const PRAZO_MIN = 60;

async function estado(): Promise<{ estado: 'feita' | 'aberta' | 'expirada'; minutos: number }> {
  const { data: u } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1 });
  if ((u?.users.length ?? 0) > 0) return { estado: 'feita', minutos: 0 };
  const { data } = await supabaseAdmin.from('configuracoes').select('valor').eq('chave', 'instalacao_aberta_em').maybeSingle();
  const desde = data?.valor ? Date.parse(data.valor) : NaN;
  const minutos = Number.isNaN(desde) ? 0 : Math.floor(PRAZO_MIN - (Date.now() - desde) / 60_000);
  return minutos > 0 ? { estado: 'aberta', minutos } : { estado: 'expirada', minutos: 0 };
}

export async function GET() {
  return NextResponse.json(await estado());
}

export async function POST(req: NextRequest) {
  const { pessoas } = (await req.json()) as { pessoas: { email: string; senha: string }[] };
  const agora = await estado();
  if (agora.estado === 'feita') return NextResponse.json({ error: 'Este app já tem login. Entre pela tela de login.' }, { status: 409 });
  if (agora.estado === 'expirada') return NextResponse.json({ error: 'expirada' }, { status: 410 });
  if (!pessoas?.length) return NextResponse.json({ error: 'Falta o e-mail e a senha.' }, { status: 400 });

  const itens: { item: string; ok: boolean; detalhe?: string }[] = [];
  for (const p of pessoas) {
    const erro = await criarLogin(p.email, p.senha);
    itens.push(erro ? { item: `Login de ${p.email}`, ok: false, detalhe: erro } : { item: `Login criado: ${p.email.trim().toLowerCase()}`, ok: true });
  }
  return NextResponse.json({ itens });
}
