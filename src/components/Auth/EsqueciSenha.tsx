'use client';

/**
 * "Esqueci minha senha" sem e-mail. O acesso é um só para a casa: se ainda
 * estiver aberto em outro aparelho, troca-se a senha lá, em Configurações >
 * Segurança. Senão, apagar o login no Supabase reabre a Configuração inicial
 * por 1 hora (schema.sql, reabre_instalacao). Os dados ficam: nenhuma tabela
 * depende do login.
 */
export default function EsqueciSenha({ onVoltar }: { onVoltar: () => void }) {
  const texto = 'text-sm text-zinc-600 dark:text-[#B8B8B8]';
  return (
    <div className="card p-8 space-y-5">
      <div>
        <p className="font-semibold text-zinc-900 dark:text-white">1. Trocar num aparelho onde o app ainda está aberto</p>
        <p className={`${texto} mt-1`}>
          Se alguém da casa ainda está com o app aberto no celular ou no computador, abra lá <strong>Configurações &gt; Segurança</strong> e troque a senha.
        </p>
      </div>
      <div>
        <p className="font-semibold text-zinc-900 dark:text-white">2. Trocar a senha por conta própria</p>
        <ol className={`${texto} mt-1 list-decimal pl-5 space-y-1`}>
          <li>Na Vercel, abra o projeto, a aba <strong>Storage</strong>, clique no nome do banco e em <strong>Open in Supabase</strong>.</li>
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
