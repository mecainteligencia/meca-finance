'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, MailCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';

/**
 * Liga o "Esqueci minha senha" por e-mail. O Supabase criado pela integração da
 * Vercel deixa o Site URL em localhost:3000, e o link do e-mail cairia lá. Só o
 * dono muda isso, no painel: o app precisaria de um token da conta. Esta tela
 * guia a pessoa a colar o endereço do app em Site URL e, quando ela confirma,
 * grava recuperacao_por_email = 'true' (lido por login/page.tsx).
 * A entrada no Supabase é pela Vercel: a conta criada por ela não tem senha própria.
 */
const CHAVE = 'recuperacao_por_email';
const REF = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split('.')[0];
const PAGINA_SUPABASE = `https://supabase.com/dashboard/project/${REF}/auth/url-configuration`;
// Aba Storage do projeto na Vercel; [team] a Vercel troca pela conta de quem clica.
// Pelo botão de instalação, o projeto nasce com o nome do repositório.
const PROJETO = process.env.NEXT_PUBLIC_VERCEL_GIT_REPO_SLUG;
const PAGINA_VERCEL = PROJETO
  ? `https://vercel.com/d?to=${encodeURIComponent(`/[team]/${PROJETO}/stores`)}&title=Abrir+o+banco+de+dados`
  : 'https://vercel.com/dashboard';

/** Endereço fixo do app (não o de uma publicação específica): é o que vai em Site URL. Fora da Vercel, o aberto agora. */
export function enderecoDoApp(): string {
  const producao = process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL;
  return producao ? `https://${producao}` : window.location.origin;
}

export default function RecuperacaoPorEmail({ onPronto }: { onPronto?: () => void }) {
  const [ligada, setLigada] = useState<boolean | null>(null);
  const [endereco, setEndereco] = useState('');
  const [copiado, setCopiado] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    setEndereco(enderecoDoApp());
    supabase.from('configuracoes').select('valor').eq('chave', CHAVE).maybeSingle()
      .then(({ data }) => setLigada(data?.valor === 'true'));
  }, []);

  async function copiar() {
    await navigator.clipboard.writeText(endereco);
    setCopiado(true);
  }

  async function confirmar() {
    setSalvando(true);
    await supabase.from('configuracoes')
      .upsert({ chave: CHAVE, valor: 'true', updated_at: new Date().toISOString() }, { onConflict: 'chave' });
    setSalvando(false);
    setLigada(true);
    onPronto?.();
  }

  const texto = 'text-sm text-zinc-600 dark:text-[#B8B8B8]';
  const botao = 'inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium border border-zinc-300 dark:border-white/15 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/5';

  if (ligada === null) return <div className="card p-5 h-24 animate-pulse" />;

  if (ligada) {
    return (
      <div className="card p-5 lg:p-6 border border-zinc-200 dark:border-white/5">
        <p className="flex items-center gap-2 font-display font-semibold text-zinc-900 dark:text-zinc-100">
          <MailCheck className="w-5 h-5 text-emerald-500" /> Recuperação de senha por e-mail ligada
        </p>
        <p className={`${texto} mt-1`}>
          Se esquecer a senha, toque em <strong>Esqueci minha senha</strong> na tela de login: o link chega no e-mail do login.
          Mudou o endereço do app? <button type="button" onClick={() => setLigada(false)} className="underline">Ver os passos de novo</button>.
        </p>
      </div>
    );
  }

  return (
    <div className="card p-5 lg:p-6 border border-zinc-200 dark:border-white/5 space-y-4">
      <div>
        <h2 className="font-display font-semibold text-zinc-900 dark:text-zinc-100">Recuperar a senha por e-mail</h2>
        <p className={`${texto} mt-0.5`}>
          Faça uma vez só (2 minutos). Depois, se alguém esquecer a senha, é só tocar em <strong>Esqueci minha senha</strong> e o link chega no e-mail.
        </p>
      </div>

      <ol className={`${texto} list-decimal pl-5 space-y-4`}>
        <li>
          Copie o endereço do seu app:
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="px-2 py-1.5 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-900 dark:text-zinc-100 break-all">{endereco}</code>
            <button type="button" onClick={copiar} className={botao}>
              {copiado ? <Check size={15} className="text-emerald-500" /> : <Copy size={15} />}
              {copiado ? 'Copiado' : 'Copiar'}
            </button>
          </div>
        </li>
        <li>
          Entre no Supabase pela Vercel: o botão abre a aba <strong>Storage</strong> do seu projeto. Lá, clique no <strong>nome do banco</strong> (não em Browse data) e depois em <strong>Open in Supabase</strong>.
          <div className="mt-2">
            <a href={PAGINA_VERCEL} target="_blank" rel="noreferrer" className={botao}>
              <ExternalLink size={15} /> Abrir o banco na Vercel
            </a>
          </div>
        </li>
        <li>
          Volte para esta aba e abra a página do endereço. Em <strong>Site URL</strong>, apague o que estiver escrito, cole o endereço do app e clique em <strong>Save changes</strong>.
          <div className="mt-2">
            <a href={PAGINA_SUPABASE} target="_blank" rel="noreferrer" className={botao}>
              <ExternalLink size={15} /> Abrir a página do endereço
            </a>
          </div>
          <p className="text-xs text-zinc-500 dark:text-[#888] mt-1.5">
            Se o Supabase pedir login, faça o passo 2 antes. Também dá para chegar lá pelo menu da esquerda: Authentication &gt; URL Configuration.
          </p>
        </li>
      </ol>

      <button type="button" onClick={confirmar} disabled={salvando} className="btn-primary w-full py-3">
        Já salvei
      </button>
    </div>
  );
}
