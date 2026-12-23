'use client';

import { useState } from 'react';

/**
 * "Esqueci minha senha" sem e-mail: o app monta o comando que troca a senha e
 * a pessoa roda no SQL Editor do próprio Supabase. Só quem é dono do projeto na
 * Vercel/Supabase consegue rodar, então a tela em si não dá acesso a ninguém.
 */
export default function SenhaPeloSupabase({ onVoltar }: { onVoltar: () => void }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [copiado, setCopiado] = useState(false);

  const aspas = (t: string) => t.replace(/'/g, "''");
  const pronto = email.includes('@') && senha.length >= 8;
  const comando = `update auth.users
set encrypted_password = extensions.crypt('${aspas(senha)}', extensions.gen_salt('bf'))
where email = '${aspas(email.trim().toLowerCase())}'
returning email;`;

  async function copiar() {
    await navigator.clipboard.writeText(comando);
    setCopiado(true);
  }

  const texto = 'text-sm text-zinc-600 dark:text-[#B8B8B8]';

  return (
    <div className="card p-8 space-y-5">
      <p className={texto}>
        Se outra pessoa da família tem acesso, peça para ela trocar a sua senha em <strong>Configurações &gt; Segurança</strong>.
        Se não, troque você mesmo pelo Supabase:
      </p>
      <div>
        <label className="label">Seu e-mail de acesso ao app</label>
        <input type="email" className="input" value={email} onChange={e => { setEmail(e.target.value); setCopiado(false); }} autoComplete="email" />
      </div>
      <div>
        <label className="label">Senha nova (8 caracteres ou mais)</label>
        <input type="text" className="input" value={senha} onChange={e => { setSenha(e.target.value); setCopiado(false); }} autoComplete="off" />
      </div>

      {pronto && (
        <>
          <button type="button" onClick={copiar} className="btn-primary w-full py-3">
            {copiado ? 'Comando copiado' : '1. Copiar o comando'}
          </button>
          <ol className={`${texto} list-decimal pl-5 space-y-1`}>
            <li>Na Vercel, abra o projeto, a aba <strong>Storage</strong>, clique no banco e em <strong>Open in Supabase</strong>.</li>
            <li>No menu da esquerda, abra o <strong>SQL Editor</strong>.</li>
            <li>Cole o comando e clique em <strong>Run</strong>.</li>
            <li>Se aparecer o seu e-mail no resultado, deu certo: volte aqui e entre com a senha nova. Se vier vazio, o e-mail está diferente do cadastrado.</li>
          </ol>
        </>
      )}

      <button type="button" onClick={onVoltar} className="w-full text-sm text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white transition-colors">
        Voltar para o login
      </button>
    </div>
  );
}
