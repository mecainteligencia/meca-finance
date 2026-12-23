'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import CodigoDuasEtapas, { precisaSegundaEtapa } from '@/components/Auth/CodigoDuasEtapas';

// Destino do link de "Esqueci minha senha". O supabase-js lê o token do endereço
// sozinho ao carregar (detectSessionInUrl) e abre uma sessão; aqui só se troca a
// senha. Fica fora do AppLayout de propósito: o AuthGuard mandaria para o login
// antes de o token ser lido.
export default function RedefinirSenhaPage() {
  const router = useRouter();
  const [estado, setEstado] = useState<'verificando' | 'codigo' | 'pronto' | 'invalido'>('verificando');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrar, setMostrar] = useState(false);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    // getSession espera o cliente terminar de ler o token do endereço.
    // Com a verificação em duas etapas ativa, o link do e-mail sozinho não basta:
    // quem tem só o e-mail não troca a senha sem o código do celular.
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return setEstado('invalido');
      setEmail(data.session.user.email ?? '');
      setEstado(await precisaSegundaEtapa() ? 'codigo' : 'pronto');
    });
  }, []);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    if (senha.length < 8) return setErro('A senha precisa ter pelo menos 8 caracteres.');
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

  const texto = 'text-sm text-zinc-600 dark:text-[#B8B8B8]';

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-transparent px-4 py-10">
      <div className="w-full max-w-sm entrada">
        <div className="mb-8 text-center">
          <img src="/logo-meca.svg" alt="Meca Finance" className="hidden dark:block h-12 mx-auto mb-5" />
          <img src="/logo-meca-claro.svg" alt="Meca Finance" className="dark:hidden h-12 mx-auto mb-5" />
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">Criar senha nova</h1>
          <p className="text-zinc-600 dark:text-zinc-400 text-sm mt-1">Escolha a nova senha de acesso da casa.</p>
        </div>

        <div className="card p-8">
          {estado === 'verificando' && (
            <div className="flex justify-center py-6">
              <div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
            </div>
          )}

          {estado === 'codigo' && <CodigoDuasEtapas onVerificado={() => setEstado('pronto')} />}

          {estado === 'invalido' && (
            <div className={`space-y-4 ${texto}`}>
              <p>Este link já foi usado ou expirou. Os links valem por pouco tempo e só funcionam uma vez.</p>
              <Link href="/login" className="btn-primary w-full flex items-center justify-center py-3">
                Pedir um link novo
              </Link>
            </div>
          )}

          {estado === 'pronto' && (
            <form onSubmit={salvar} className="space-y-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15">
                  <KeyRound className="h-5 w-5 text-primary" />
                </div>
                <p className={texto}>
                  Acesso de <strong className="text-zinc-900 dark:text-white">{email}</strong>
                </p>
              </div>

              {/* Para o gerenciador de senhas do navegador saber de qual login é a senha nova. */}
              <input type="email" value={email} autoComplete="username" readOnly hidden />
              <div>
                <label className="label">Senha nova</label>
                <div className="relative">
                  <input
                    type={mostrar ? 'text' : 'password'}
                    className="input pr-12"
                    placeholder="Pelo menos 8 caracteres"
                    value={senha}
                    onChange={e => setSenha(e.target.value)}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setMostrar(m => !m)}
                    aria-label={mostrar ? 'Esconder a senha' : 'Mostrar a senha'}
                    className="absolute inset-y-0 right-0 px-4 text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white"
                  >
                    {mostrar ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                <p className="text-xs text-zinc-500 dark:text-[#888] mt-1.5">
                  Deixe o navegador guardar. Depois, avise quem mais usa o app.
                </p>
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
