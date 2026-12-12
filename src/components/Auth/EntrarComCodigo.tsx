'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';

// Login sem senha: o Supabase manda um código para o e-mail e a pessoa digita aqui.
// Código e não link: no iPhone o link abriria no Safari, e o login ficaria no
// navegador em vez do app instalado. O e-mail só traz o código se o modelo
// "Magic Link" do Supabase tiver {{ .Token }} (ver README).
export default function EntrarComCodigo({ onEntrou, onVoltar }: { onEntrou: () => void; onVoltar: () => void }) {
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    const { error } = await supabase.auth.signInWithOtp({
      email,
      // Sem cadastro novo por aqui: só entra quem já tem login.
      options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/dashboard` },
    });
    setCarregando(false);
    // E-mail sem login segue como se tivesse dado certo, de propósito: a tela não
    // confirma quem tem acesso. Os outros erros são falha real de envio.
    const semLogin = ['otp_disabled', 'signup_disabled', 'user_not_found'];
    if (error && !semLogin.includes(error.code ?? '')) {
      setErro(error.status === 429
        ? 'Muitas tentativas. Espere alguns minutos e tente de novo.'
        : 'Não foi possível enviar o código. Se continuar, o envio de e-mails do app precisa ser configurado (veja o README).');
      return;
    }
    setEnviado(true);
  }

  async function verificar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    const { error } = await supabase.auth.verifyOtp({ email, token: codigo, type: 'email' });
    setCarregando(false);
    if (error) {
      setErro('Código inválido ou vencido. Confira o e-mail mais recente ou peça outro código.');
      setCodigo('');
      return;
    }
    onEntrou();
  }

  const spinner = <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />;
  const erroBox = erro && (
    <p className="text-sm text-rose-600 bg-rose-400/10 border border-rose-400/20 rounded-xl px-3 py-2">{erro}</p>
  );
  const link = 'w-full text-sm text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white transition-colors';

  return (
    <div className="card p-8">
      {enviado ? (
        <form onSubmit={verificar} className="space-y-5">
          <p className="text-sm text-zinc-600 dark:text-[#B8B8B8]">
            Se <strong className="text-zinc-900 dark:text-white">{email}</strong> tiver acesso ao app, um código chega nesse e-mail em instantes. Confira também o spam.
          </p>
          <div>
            <label className="label">Código do e-mail</label>
            <input
              className="input text-center text-lg tracking-[0.4em]"
              value={codigo}
              onChange={e => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 10))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              required
              autoFocus
            />
          </div>
          {erroBox}
          <button type="submit" disabled={carregando || codigo.length < 6} className="btn-primary w-full flex items-center justify-center gap-2 py-3">
            {carregando && spinner}
            Entrar
          </button>
          <button type="button" onClick={() => { setEnviado(false); setCodigo(''); setErro(''); }} className={link}>
            Não chegou? Pedir outro código
          </button>
        </form>
      ) : (
        <form onSubmit={enviar} className="space-y-5">
          <p className="text-sm text-zinc-600 dark:text-[#B8B8B8]">
            Sem senha: você recebe um código no e-mail e digita aqui.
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
          {erroBox}
          <button type="submit" disabled={carregando} className="btn-primary w-full flex items-center justify-center gap-2 py-3">
            {carregando && spinner}
            Enviar código
          </button>
        </form>
      )}
      <button type="button" onClick={onVoltar} className={`mt-4 ${link}`}>
        Entrar com senha
      </button>
    </div>
  );
}
