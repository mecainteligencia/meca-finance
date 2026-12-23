'use client';

/**
 * "Esqueci minha senha" sem e-mail. Com mais de uma pessoa, a outra troca a
 * senha em Configurações > Segurança. Sozinho: apagar o próprio login no
 * Supabase reabre a Configuração inicial por 1 hora (schema.sql,
 * reabre_instalacao). Os dados ficam: nenhuma tabela depende do login.
 */
export default function EsqueciSenha({ onVoltar }: { onVoltar: () => void }) {
  const texto = 'text-sm text-zinc-600 dark:text-[#B8B8B8]';
  return (
    <div className="card p-8 space-y-5">
      <div>
        <p className="font-semibold text-zinc-900 dark:text-white">1. Pedir a alguém que tem acesso para criar uma nova senha</p>
        <p className={`${texto} mt-1`}>
          Peça para essa pessoa abrir <strong>Configurações &gt; Segurança</strong> e tocar em <strong>Trocar senha</strong> no seu e-mail.
        </p>
      </div>
      <div>
        <p className="font-semibold text-zinc-900 dark:text-white">2. Trocar a senha por conta própria</p>
        <ol className={`${texto} mt-1 list-decimal pl-5 space-y-1`}>
          <li>Na Vercel, abra o projeto, a aba <strong>Storage</strong>, clique no banco e em <strong>Open in Supabase</strong>.</li>
          <li>No menu da esquerda, abra <strong>Authentication</strong>.</li>
          <li>Clique no seu e-mail e depois em <strong>Delete user</strong>. Confirme.</li>
          <li>Volte aqui e recarregue a página: a <strong>Configuração inicial</strong> abre de novo. Crie o acesso com uma senha nova.</li>
        </ol>
        <p className={`${texto} mt-2`}>
          Seus gastos, cartões e categorias não são apagados: só o login é refeito. Faça tudo de uma vez: a tela fica aberta por 1 hora.
        </p>
      </div>
      <button type="button" onClick={onVoltar} className="w-full text-sm text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white transition-colors">
        Voltar para o login
      </button>
    </div>
  );
}
