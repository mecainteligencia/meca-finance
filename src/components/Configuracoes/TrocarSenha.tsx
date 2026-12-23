'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';

/** Troca a senha do acesso da casa. Campo de senha de verdade, para o navegador oferecer guardar a nova. */
export default function TrocarSenha() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ''));
  }, []);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setAviso('');
    if (senha.length < 8) return setAviso('A senha precisa ter pelo menos 8 caracteres.');
    setOcupado(true);
    const { error } = await supabase.auth.updateUser({ password: senha });
    setOcupado(false);
    if (error) {
      setAviso(error.code === 'same_password' ? 'A senha nova precisa ser diferente da atual.' : 'Não foi possível trocar agora. Tente de novo em instantes.');
      return;
    }
    setSenha('');
    setAviso('Senha trocada. Avise quem mais usa o app.');
  }

  return (
    <div className="card p-5 lg:p-6 border border-zinc-200 dark:border-white/5">
      <h2 className="font-display font-semibold text-zinc-900 dark:text-zinc-100">Senha do app</h2>
      <p className="text-sm text-zinc-600 dark:text-[#B8B8B8] mt-0.5">
        Todo mundo da casa entra com <strong>{email}</strong> e a mesma senha. Trocou a senha? Avise quem mais usa o app.
      </p>
      <form onSubmit={salvar} className="mt-4 flex flex-wrap gap-2">
        <input type="email" value={email} autoComplete="username" readOnly hidden />
        <input type="password" className="input flex-1 min-w-[12rem]" placeholder="Senha nova (8 ou mais)" value={senha}
          onChange={e => setSenha(e.target.value)} required minLength={8} autoComplete="new-password" />
        <button type="submit" disabled={ocupado}
          className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold bg-primary text-[#131316] hover:brightness-95 disabled:opacity-60">
          {ocupado && <Loader2 size={16} className="animate-spin" />}
          Trocar senha
        </button>
      </form>
      {aviso && <p className="mt-3 text-sm text-zinc-700 dark:text-[#DDD]">{aviso}</p>}
    </div>
  );
}
