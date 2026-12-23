'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, Clock, AlertTriangle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import RecuperacaoPorEmail from '@/components/Configuracoes/RecuperacaoPorEmail';

interface Item { item: string; ok: boolean; detalhe?: string }
type Estado = { estado: 'feita' | 'aberta' | 'expirada'; minutos: number };

const REFAZER = (
  <ol className="list-decimal pl-5 space-y-1 mt-2">
    <li>Na Vercel, abra o projeto <strong>meca-finance</strong> e a aba <strong>Deployments</strong>.</li>
    <li>Na publicação de cima, clique nos <strong>⋯</strong> e em <strong>Redeploy</strong>.</li>
    <li>Espere terminar (uns 3 minutos) e abra o app de novo. Você ganha mais 1 hora.</li>
  </ol>
);

export default function Instalacao() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [itens, setItens] = useState<Item[] | null>(null);
  const [entrou, setEntrou] = useState(false);

  useEffect(() => {
    fetch('/api/instalacao').then(r => r.json()).then((e: Estado) => {
      if (e.estado === 'feita') window.location.replace('/login');
      else setEstado(e);
    });
  }, []);

  async function aplicar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    // Um login para toda a casa; os nomes de quem lança ficam dentro do app (guia de boas-vindas).
    const pessoas = [{ email, senha }];
    try {
      const r = await fetch('/api/instalacao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pessoas }),
      });
      const d = await r.json();
      if (r.status === 410) setEstado({ estado: 'expirada', minutos: 0 });
      else if (!r.ok) setErro(d.error ?? 'Não deu certo. Tente de novo.');
      else {
        // Já entra com o login criado: o passo da recuperação de senha grava a escolha como usuário logado.
        if (d.itens[0]?.ok) setEntrou(!(await supabase.auth.signInWithPassword({ email, password: senha })).error);
        setItens(d.itens);
      }
    } catch {
      setErro('Sem conexão com o app. Confira a internet e tente de novo.');
    }
    setCarregando(false);
  }

  const texto = 'text-sm text-zinc-600 dark:text-[#B8B8B8]';

  let conteudo: React.ReactNode;
  if (!estado) {
    conteudo = <div className="card p-8 h-48 animate-pulse" />;
  } else if (itens) {
    const criouDono = itens[0]?.ok;
    conteudo = (
      <div className="card p-8 space-y-4">
        <ul className="space-y-3">
          {itens.map((i, n) => (
            <li key={n} className="flex gap-3 text-sm">
              {i.ok ? <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" /> : <XCircle className="w-5 h-5 text-rose-500 shrink-0" />}
              <span className="text-zinc-700 dark:text-[#DDD]">
                {i.item}
                {i.detalhe && <span className="block text-zinc-500 dark:text-[#999] mt-0.5">{i.detalhe}</span>}
              </span>
            </li>
          ))}
        </ul>
        {criouDono && entrou ? (
          <>
            <p className={texto}>Pronto. Falta só um passo, para não ficar sem acesso se um dia esquecer a senha:</p>
            <RecuperacaoPorEmail onPronto={() => window.location.replace('/boas-vindas')} />
            <a href="/boas-vindas" className="block text-center text-sm underline text-zinc-500 dark:text-[#999] hover:text-zinc-900 dark:hover:text-white">
              Fazer depois (fica em Configurações &gt; Segurança)
            </a>
          </>
        ) : criouDono ? (
          <a href="/login" className="btn-primary w-full flex items-center justify-center py-3">Ir para o login</a>
        ) : (
          <button type="button" onClick={() => setItens(null)} className="btn-primary w-full py-3">Tentar de novo</button>
        )}
      </div>
    );
  } else if (estado.estado === 'expirada') {
    conteudo = (
      <div className="card p-8 space-y-3">
        <p className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-white">
          <Clock className="w-5 h-5 text-amber-500" /> O prazo de 1 hora passou
        </p>
        <div className={texto}>
          Por segurança, o primeiro login só pode ser criado até 1 hora depois da instalação. Não perdeu nada: é só reabrir o prazo.
          {REFAZER}
        </div>
      </div>
    );
  } else {
    conteudo = (
      <form onSubmit={aplicar} className="card p-8 space-y-5">
        <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-zinc-700 dark:text-[#DDD]">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 text-amber-500" /> Faça agora, sem parar no meio
          </p>
          <p className="mt-1">
            Por segurança, esta tela só funciona até 1 hora depois da instalação. Faltam <strong>{estado.minutos} minutos</strong>.
            Leva 1 minuto: crie o e-mail e a senha de acesso ao app.
          </p>
          <details className="mt-2">
            <summary className="cursor-pointer underline">E se o prazo passar?</summary>
            {REFAZER}
          </details>
        </div>

        <div>
          <label className="label">E-mail da sua conta do GitHub</label>
          <input type="email" className="input" placeholder="seu@email.com" value={email}
            onChange={e => setEmail(e.target.value)} required autoComplete="email" />
          <p className="text-xs text-zinc-500 dark:text-[#888] mt-1.5">
            Use o mesmo e-mail com que você criou a conta no GitHub: é nele que chega o link se um dia esquecer a senha.
          </p>
        </div>
        <div>
          <label className="label">Crie uma senha para entrar no app</label>
          <input type="password" className="input" placeholder="Pelo menos 8 caracteres" value={senha}
            onChange={e => setSenha(e.target.value)} required minLength={8} autoComplete="new-password" />
          <p className="text-xs text-zinc-500 dark:text-[#888] mt-1.5">
            É a senha do app, não a do Gmail nem a do GitHub. Deixe o navegador guardar.
          </p>
        </div>

        <p className={texto}>
          Este é o acesso de toda a casa: todo mundo entra com o mesmo e-mail e senha. Os nomes de quem lança os gastos você coloca dentro do app.
        </p>

        {erro && <p className="text-sm text-rose-600 bg-rose-400/10 border border-rose-400/20 rounded-xl px-3 py-2">{erro}</p>}

        <button type="submit" disabled={carregando} className="btn-primary w-full flex items-center justify-center gap-2 py-3">
          {carregando && <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
          Criar meu acesso
        </button>
      </form>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-transparent px-4 py-10">
      <div className="w-full max-w-md entrada">
        <div className="mb-8 text-center">
          <img src="/logo-meca.svg" alt="Meca Finance" className="hidden dark:block h-12 mx-auto mb-5" />
          <img src="/logo-meca-claro.svg" alt="Meca Finance" className="dark:hidden h-12 mx-auto mb-5" />
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">Configuração inicial</h1>
          <p className="text-zinc-600 dark:text-zinc-400 text-sm mt-1">O seu app está no ar. Falta só o acesso da casa.</p>
        </div>
        {conteudo}
      </div>
    </div>
  );
}
