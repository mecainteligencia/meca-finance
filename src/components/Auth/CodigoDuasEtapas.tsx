'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';

/**
 * A sessão aberta só com a senha ainda precisa do código do app autenticador?
 * Lê o token guardado no aparelho, sem ir ao servidor.
 */
export async function precisaSegundaEtapa(): Promise<boolean> {
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return data?.nextLevel === 'aal2' && data.currentLevel !== 'aal2';
}

export default function CodigoDuasEtapas({ onVerificado }: { onVerificado: () => void }) {
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [verificando, setVerificando] = useState(false);

  async function verificar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setVerificando(true);
    const { data } = await supabase.auth.mfa.listFactors();
    const fator = data?.totp[0];
    const { error } = fator
      ? await supabase.auth.mfa.challengeAndVerify({ factorId: fator.id, code: codigo })
      : { error: true };
    setVerificando(false);
    if (error) {
      setErro('Código inválido. Confira no app autenticador e digite o código atual.');
      setCodigo('');
      return;
    }
    onVerificado();
  }

  async function sair() {
    await supabase.auth.signOut();
    window.location.replace('/login');
  }

  return (
    <form onSubmit={verificar} className="space-y-5">
      <p className="text-sm text-zinc-600 dark:text-[#B8B8B8]">
        Abra o app autenticador no celular e digite o código de 6 números do Financeiro.
      </p>
      <div>
        <label className="label">Código</label>
        <input
          className="input text-center text-lg tracking-[0.4em]"
          value={codigo}
          onChange={e => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000000"
          required
          autoFocus
        />
      </div>
      {erro && (
        <p className="text-sm text-rose-600 bg-rose-400/10 border border-rose-400/20 rounded-xl px-3 py-2">
          {erro}
        </p>
      )}
      <button
        type="submit"
        disabled={verificando || codigo.length !== 6}
        className="btn-primary w-full flex items-center justify-center gap-2 py-3"
      >
        {verificando && <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
        Confirmar
      </button>
      <button
        type="button"
        onClick={sair}
        className="w-full text-sm text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white transition-colors"
      >
        Entrar com outra conta
      </button>
    </form>
  );
}
