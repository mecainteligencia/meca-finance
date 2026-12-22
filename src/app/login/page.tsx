import { getGeneralConfig } from '@/lib/config';
import LoginForm from '@/components/Auth/LoginForm';

// Sem isso, o Next.js pré-renderiza a tela em build time e congela o nome/logo
// até o próximo deploy — a personalização não refletiria mudanças feitas depois.
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const { nomeSistema, nomePessoa1, nomePessoa2 } = await getGeneralConfig();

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

        <LoginForm />

        <p className="text-center text-xs text-zinc-400 mt-6">
          Acesso exclusivo — família {nomePessoa1} {nomePessoa2}
        </p>
      </div>
    </div>
  );
}
