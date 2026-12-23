import { createClient } from '@supabase/supabase-js';

/**
 * Cliente Supabase com service role — SOMENTE servidor.
 * Ignora RLS (usado por rotas de API que consultam tabelas sem uma
 * sessão de usuário, ex.: leitura de configuração de IA, envio de push).
 *
 * NUNCA importar em componentes client — a service role key daria
 * acesso total ao banco se vazasse para o browser.
 */
export const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  // A integração Supabase da Vercel cria as chaves novas (publishable/secret) em vez
  // das antigas (anon/service_role); as duas funcionam igual com o supabase-js.
  (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY)!,
  { auth: { persistSession: false } }
);
