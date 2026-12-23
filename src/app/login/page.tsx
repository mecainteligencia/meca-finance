import { redirect } from 'next/navigation';
import { getGeneralConfig } from '@/lib/config';
import { supabaseAdmin } from '@/lib/supabase-admin';
import LoginForm from '@/components/Auth/LoginForm';

// Sem isso, o Next.js pré-renderiza a tela em build time e congela o nome/logo
// até o próximo deploy — a personalização não refletiria mudanças feitas depois.
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  // App recém-instalado, sem nenhum login: vai para a Configuração inicial.
  const { data } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1 });
  if (data && data.users.length === 0) redirect('/instalacao');

  const { nomeSistema, nomePessoa1, nomePessoa2 } = await getGeneralConfig();
  const { data: chaves } = await supabaseAdmin.from('configuracoes').select('chave, valor')
    .in('chave', ['login_por_email', 'recuperacao_por_email']);
  const ligada = (chave: string) => chaves?.some(c => c.chave === chave && c.valor === 'true') ?? false;

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-transparent px-4">
      <div className="w-full max-w-sm entrada">
        <div className="mb-10 text-center">
          {/* Duas versões: letras brancas no escuro, escuras no tema claro. */}
          <img src="/logo-meca.svg" alt="Meca Finance" className="hidden dark:block h-14 mx-auto mb-6" />
          <img src="/logo-meca-claro.svg" alt="Meca Finance" className="dark:hidden h-14 mx-auto mb-6" />
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">{nomeSistema}</h1>
          <p className="text-zinc-600 dark:text-zinc-400 text-sm mt-1">{nomePessoa1} {nomePessoa2}</p>
        </div>

        <LoginForm porEmail={ligada('login_por_email')} recuperaPorEmail={ligada('recuperacao_por_email')} />

        <p className="text-center text-xs text-zinc-400 mt-6">
          Acesso exclusivo — família {nomePessoa1} {nomePessoa2}
        </p>
      </div>
    </div>
  );
}
