'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import CodigoDuasEtapas, { precisaSegundaEtapa } from './CodigoDuasEtapas';
import EntrarComCodigo from './EntrarComCodigo';
import EsqueciSenha from './EsqueciSenha';
import { enderecoDoApp } from '@/components/Configuracoes/RecuperacaoPorEmail';

/** Para onde ir depois de entrar: o ?voltar= (ex.: a autorização de um conector), só se for deste site. */
function destino(): string {
  const voltar = new URLSearchParams(window.location.search).get('voltar');
  if (!voltar) return '/dashboard';
  const url = new URL(voltar, window.location.origin);
  return url.origin === window.location.origin ? url.pathname + url.search : '/dashboard';
}

/**
 * O link de "Esqueci minha senha" só abre o app se o Site URL do Supabase tiver o
 * endereço dele, o que a instalação pelo botão da Vercel não faz. A pessoa cola o
 * endereço uma vez (RecuperacaoPorEmail), o que liga recuperaPorEmail.
 * porEmail ("Entrar com código") exige também o modelo do e-mail com o código
 * (README, chave login_por_email) e liga a recuperação junto.
 * Sem e-mail, ou se ele não chegar, EsqueciSenha ensina o caminho sem e-mail.
 */
export default function LoginForm({ porEmail = false, recuperaPorEmail = false }: { porEmail?: boolean; recuperaPorEmail?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [recuperando, setRecuperando] = useState(false);
  const [linkEnviado, setLinkEnviado] = useState(false);
  const [etapaCodigo, setEtapaCodigo] = useState(false);
  const [porCodigo, setPorCodigo] = useState(false);
  const [semEmail, setSemEmail] = useState(false);

  // Quem já passou pela senha mas não pelo código volta para cá (o AuthGuard
  // redireciona): pula direto para o código em vez de pedir a senha de novo.
  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session && await precisaSegundaEtapa()) setEtapaCodigo(true);
    });
  }, []);

  async function enviarLink(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${enderecoDoApp()}/redefinir-senha`,
    });
    setCarregando(false);
    // Rate limit e erro de configuração aparecem; "e-mail não cadastrado" o Supabase
    // não revela, e a mensagem de sucesso também não, para não confirmar quem tem acesso.
    if (error) {
      setErro(error.status === 429
        ? 'Muitas tentativas. Espere alguns minutos e tente de novo.'
        : 'Não foi possível enviar o e-mail agora. Tente de novo em instantes.');
      return;
    }
    setLinkEnviado(true);
  }

  if (recuperando && (semEmail || !(porEmail || recuperaPorEmail))) {
    return <EsqueciSenha onVoltar={() => { setRecuperando(false); setSemEmail(false); setLinkEnviado(false); }} />;
  }

  if (recuperando) {
    return (
      <div className="card p-8">
        {linkEnviado ? (
          <p className="text-sm text-zinc-600 dark:text-[#B8B8B8]">
            Se <strong className="text-zinc-900 dark:text-white">{email}</strong> tiver acesso ao app, um link para criar uma senha nova chega nesse e-mail em alguns minutos, em inglês, com o título <strong>Reset your password</strong>. Toque em <strong>Reset password</strong>. Confira também o spam.
          </p>
        ) : (
          <form onSubmit={enviarLink} className="space-y-5">
            <p className="text-sm text-zinc-600 dark:text-[#B8B8B8]">
              Informe seu e-mail. Você vai receber um link para criar uma senha nova.
            </p>
            <div>
              <label className="label">Email</label>
              <input
                type="email"
                className="input"
                placeholder="seu@email.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                autoComplete="email"
                autoFocus
              />
            </div>
            {erro && (
              <p className="text-sm text-rose-600 bg-rose-400/10 border border-rose-400/20 rounded-xl px-3 py-2">
                {erro}
              </p>
            )}
            <button type="submit" disabled={carregando} className="btn-primary w-full flex items-center justify-center gap-2 py-3">
              {carregando && <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
              Enviar link
            </button>
          </form>
        )}
        {linkEnviado && (
          <button type="button" onClick={() => setSemEmail(true)} className="w-full mt-4 text-sm underline text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white">
            O e-mail não chegou?
          </button>
        )}
        <button
          type="button"
          onClick={() => { setRecuperando(false); setLinkEnviado(false); setErro(''); }}
          className="w-full mt-4 text-sm text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white transition-colors"
        >
          Voltar para o login
        </button>
      </div>
    );
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setCarregando(true);

    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });

    if (error) {
      setErro('Email ou senha inválidos.');
      setCarregando(false);
      return;
    }

    setCarregando(false);
    await aposEntrar();
  }

  // Depois de entrar (por senha ou por código do e-mail): pede o app autenticador
  // se a pessoa ativou a verificação em duas etapas.
  async function aposEntrar() {
    if (await precisaSegundaEtapa()) {
      setPorCodigo(false);
      setEtapaCodigo(true);
      return;
    }
    router.replace(destino());
  }

  if (porCodigo) {
    return <EntrarComCodigo onEntrou={aposEntrar} onVoltar={() => setPorCodigo(false)} />;
  }

  if (etapaCodigo) {
    return (
      <div className="card p-8">
        <CodigoDuasEtapas onVerificado={() => router.replace(destino())} />
      </div>
    );
  }

  return (
    <div className="card p-8">
      <form onSubmit={handleLogin} className="space-y-5">
        <div>
          <label className="label">Email</label>
          <input
            type="email"
            className="input"
            placeholder="seu@email.com"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
        </div>

        <div>
          <label className="label">Senha</label>
          <input
            type="password"
            className="input"
            placeholder="••••••••"
            value={senha}
            onChange={e => setSenha(e.target.value)}
            required
            autoComplete="current-password"
          />
        </div>

        {erro && (
          <p className="text-sm text-rose-600 bg-rose-400/10 border border-rose-400/20 rounded-xl px-3 py-2">
            {erro}
          </p>
        )}

        <button
          type="submit"
          disabled={carregando}
          className="btn-primary w-full flex items-center justify-center gap-2 py-3"
        >
          {carregando ? (
            <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          ) : null}
          Entrar
        </button>
      </form>
      {porEmail && (
        <button
          type="button"
          onClick={() => { setPorCodigo(true); setErro(''); }}
          className="w-full mt-4 text-sm text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white transition-colors"
        >
          Entrar com código por e-mail
        </button>
      )}
      <button
        type="button"
        onClick={() => { setRecuperando(true); setErro(''); }}
        className="w-full mt-4 text-sm text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white transition-colors"
      >
        Esqueci minha senha
      </button>
    </div>
  );
}
