import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';

/**
 * Configuração inicial (tela /instalacao). Faz no Supabase da pessoa o que o README
 * manda fazer à mão: fecha o cadastro aberto, registra o endereço do app, troca o
 * e-mail de login para código e cria os logins.
 *
 * Não pede login: quem prova que é dono é o código de acesso do Supabase (Access
 * Token). Ele só altera este projeto se for da conta dona dele; sem isso nada muda
 * e nenhum login é criado. O código é usado nesta chamada e não é guardado.
 */

interface Pessoa { email: string; senha: string }
interface Corpo { token: string; pessoas: Pessoa[]; gmail?: { email: string; senhaApp: string } }
interface Item { item: string; ok: boolean; detalhe?: string }

const ref = () => new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split('.')[0];

async function configurarAuth(token: string, corpo: Record<string, unknown>) {
  return fetch(`https://api.supabase.com/v1/projects/${ref()}/config/auth`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
}

function erroDoCodigo(status: number): string {
  if (status === 401) return 'Código de acesso inválido ou vencido. Gere um novo no Supabase.';
  if (status === 403) return 'O código não tem permissão. Ao gerar, marque "Auth config" e "Project settings" como leitura e escrita.';
  if (status === 404) return 'Esse código não é da conta dona deste app. Gere o código entrando no Supabase pelo botão "Open in Supabase" da Vercel.';
  return `O Supabase recusou agora (erro ${status}). Tente de novo em alguns minutos.`;
}

export async function POST(req: NextRequest) {
  const { token, pessoas, gmail } = (await req.json()) as Corpo;
  if (!token?.trim() || !pessoas?.length) {
    return NextResponse.json({ error: 'Falta o código de acesso ou o login.' }, { status: 400 });
  }

  // Endereço fixo do app (domínio de produção) e o endereço aberto agora, se for outro.
  const producao = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const site = producao ? `https://${producao}` : req.nextUrl.origin;
  const enderecos = [...new Set([site, req.nextUrl.origin])].map(e => `${e}/**`).join(',');

  // 1. Fecha o cadastro, registra o endereço e passa o e-mail de login a trazer o código.
  // É também a prova de dono: se o código não for deste projeto, para aqui.
  const r = await configurarAuth(token.trim(), {
    disable_signup: true,
    site_url: site,
    uri_allow_list: enderecos,
    mailer_subjects_magic_link: 'Seu código para entrar',
    mailer_templates_magic_link_content:
      '<h2>Seu código para entrar</h2><p>Digite no app: <strong>{{ .Token }}</strong></p><p>Se não foi você, ignore este e-mail.</p>',
  });
  if (!r.ok) return NextResponse.json({ error: erroDoCodigo(r.status) }, { status: 400 });

  const itens: Item[] = [
    { item: 'Cadastro aberto fechado: só entra quem você criar aqui', ok: true },
    { item: `Endereço do app registrado (${site})`, ok: true },
    { item: 'Entrar com código por e-mail ligado', ok: true },
  ];

  // 2. Logins. Se o e-mail já existir, fica como está (a senha não muda).
  for (const p of pessoas) {
    const email = p.email.trim().toLowerCase();
    const { error } = await supabaseAdmin.auth.admin.createUser({ email, password: p.senha, email_confirm: true });
    if (!error) itens.push({ item: `Login criado: ${email}`, ok: true });
    else if (error.code === 'email_exists') itens.push({ item: `Login de ${email} já existia (a senha não mudou)`, ok: true });
    else if (error.code === 'weak_password') itens.push({ item: `Login de ${email}`, ok: false, detalhe: 'Senha fraca: use pelo menos 8 caracteres, com letras e números.' });
    else itens.push({ item: `Login de ${email}`, ok: false, detalhe: error.message });
  }

  // 3. Opcional: e-mails saindo do Gmail da pessoa, sem o limite do envio de teste do Supabase.
  if (gmail?.email && gmail.senhaApp) {
    const s = await configurarAuth(token.trim(), {
      smtp_host: 'smtp.gmail.com',
      smtp_port: '587',
      smtp_user: gmail.email.trim(),
      smtp_pass: gmail.senhaApp.replace(/\s/g, ''),
      smtp_admin_email: gmail.email.trim(),
      smtp_sender_name: 'Meca Finance',
    });
    itens.push(s.ok
      ? { item: `E-mails do app saindo do seu Gmail (${gmail.email.trim()})`, ok: true }
      : { item: 'E-mails pelo Gmail', ok: false, detalhe: `O Supabase recusou (erro ${s.status}). Confira o Gmail e a senha de app.` });
  }

  // Quem tem acesso agora: um login que você não reconhece deve ser apagado no Supabase.
  const { data } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 50 });
  const todos = (data?.users ?? []).map(u => u.email).filter(Boolean);
  const pedidos = new Set(pessoas.map(p => p.email.trim().toLowerCase()));
  const outros = todos.filter(e => !pedidos.has(e!));
  if (outros.length) {
    itens.push({ item: 'Também têm acesso', ok: false, detalhe: `${outros.join(', ')}. Se não reconhecer, apague em Authentication > Users no Supabase.` });
  }

  return NextResponse.json({ itens });
}
