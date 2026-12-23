import { supabaseAdmin } from './supabase-admin';

/**
 * Cria um login do app. A marca criado_pelo_app é o que a trava do banco
 * (schema.sql, so_contas_do_app) exige: sem ela, a conta é recusada.
 * Devolve null se deu certo, ou a mensagem para mostrar.
 */
export async function criarLogin(email: string, senha: string): Promise<string | null> {
  const { error } = await supabaseAdmin.auth.admin.createUser({
    email: email.trim().toLowerCase(),
    password: senha,
    email_confirm: true,
    app_metadata: { criado_pelo_app: true },
  });
  if (!error) return null;
  if (error.code === 'email_exists') return 'Esse e-mail já tem acesso.';
  if (error.code === 'weak_password') return 'Senha fraca: use pelo menos 8 caracteres, com letras e números.';
  return 'Não foi possível criar o login agora. Tente de novo em instantes.';
}
