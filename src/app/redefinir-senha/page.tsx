'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import CodigoDuasEtapas, { precisaSegundaEtapa } from '@/components/Auth/CodigoDuasEtapas';

// Destino do link de "Esqueci minha senha". O supabase-js lê o token do endereço
// sozinho ao carregar (detectSessionInUrl) e abre uma sessão; aqui só se troca a
// senha. Fica fora do AppLayout de propósito: o AuthGuard mandaria para o login
// antes de o token ser lido.
export default function RedefinirSenhaPage() {
  const router = useRouter();
  const [estado, setEstado] = useState<'verificando' | 'codigo' | 'pronto' | 'invalido'>('verificando');
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    // getSession espera o cliente terminar de ler o token do endereço.
    // Com a verificação em duas etapas ativa, o link do e-mail sozinho não basta:
    // quem tem só o e-mail não troca a senha sem o código do celular.
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return setEstado('invalido');
      setEstado(await precisaSegundaEtapa() ? 'codigo' : 'pronto');
    });
  }, []);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    if (senha.length < 8) return setErro('A senha precisa ter pelo menos 8 caracteres.');
    if (senha !== confirmacao) return setErro('As duas senhas não são iguais.');
    setSalvando(true);
    const { error } = await supabase.auth.updateUser({ password: senha });
    setSalvando(false);
    if (error) {
      setErro(error.code === 'same_password'
        ? 'A senha nova precisa ser diferente da antiga.'
        : 'Não foi possível salvar a senha. Peça um link novo e tente de novo.');
      return;
    }
    router.replace('/dashboard');
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-sm animate-fade-in">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-white text-center mb-8">Criar senha nova</h1>
        <div className="card p-8">
          {estado === 'verificando' && (
            <div className="flex justify-center py-6">
              <div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
            </div>
          )}

          {estado === 'codigo' && <CodigoDuasEtapas onVerificado={() => setEstado('pronto')} />}

          {estado === 'invalido' && (
            <div className="space-y-4 text-sm text-zinc-600 dark:text-[#B8B8B8]">
              <p>Este link é inválido ou já expirou. Os links valem por pouco tempo e só podem ser usados uma vez.</p>
              <Link href="/login" className="btn-primary w-full flex items-center justify-center py-3">
                Pedir um link novo
              </Link>
            </div>
          )}

          {estado === 'pronto' && (
            <form onSubmit={salvar} className="space-y-5">
              <div>
                <label className="label">Senha nova</label>
                <input
                  type="password"
                  className="input"
                  value={senha}
                  onChange={e => setSenha(e.target.value)}
                  required
                  autoComplete="new-password"
                  autoFocus
                />
              </div>
              <div>
                <label className="label">Repita a senha nova</label>
                <input
                  type="password"
                  className="input"
                  value={confirmacao}
                  onChange={e => setConfirmacao(e.target.value)}
                  required
                  autoComplete="new-password"
                />
              </div>
              {erro && (
                <p className="text-sm text-rose-600 bg-rose-400/10 border border-rose-400/20 rounded-xl px-3 py-2">
                  {erro}
                </p>
              )}
              <button type="submit" disabled={salvando} className="btn-primary w-full flex items-center justify-center gap-2 py-3">
                {salvando && <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                Salvar e entrar
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
