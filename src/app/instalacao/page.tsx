'use client';

import { useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';

interface Item { item: string; ok: boolean; detalhe?: string }

export default function Instalacao() {
  const [token, setToken] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [outra, setOutra] = useState(false);
  const [email2, setEmail2] = useState('');
  const [senha2, setSenha2] = useState('');
  const [comGmail, setComGmail] = useState(false);
  const [gmail, setGmail] = useState('');
  const [senhaApp, setSenhaApp] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [itens, setItens] = useState<Item[] | null>(null);

  async function aplicar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    const pessoas = [{ email, senha }, ...(outra && email2 ? [{ email: email2, senha: senha2 }] : [])];
    try {
      const r = await fetch('/api/instalacao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, pessoas, gmail: comGmail ? { email: gmail, senhaApp } : undefined }),
      });
      const d = await r.json();
      if (!r.ok) setErro(d.error ?? 'Não deu certo. Tente de novo.');
      else { setItens(d.itens); setToken(''); }
    } catch {
      setErro('Sem conexão com o app. Confira a internet e tente de novo.');
    }
    setCarregando(false);
  }

  const caixaErro = erro && (
    <p className="text-sm text-rose-600 bg-rose-400/10 border border-rose-400/20 rounded-xl px-3 py-2">{erro}</p>
  );

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-transparent px-4 py-10">
      <div className="w-full max-w-md entrada">
        <div className="mb-8 text-center">
          <img src="/logo-meca.svg" alt="Meca Finance" className="hidden dark:block h-12 mx-auto mb-5" />
          <img src="/logo-meca-claro.svg" alt="Meca Finance" className="dark:hidden h-12 mx-auto mb-5" />
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">Configuração inicial</h1>
          <p className="text-zinc-600 dark:text-zinc-400 text-sm mt-1">Uma vez só. Depois é só entrar.</p>
        </div>

        {itens ? (
          <div className="card p-8 space-y-4">
            <ul className="space-y-3">
              {itens.map((i, n) => (
                <li key={n} className="flex gap-3 text-sm">
                  {i.ok
                    ? <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                    : <XCircle className="w-5 h-5 text-rose-500 shrink-0" />}
                  <span className="text-zinc-700 dark:text-[#DDD]">
                    {i.item}
                    {i.detalhe && <span className="block text-zinc-500 dark:text-[#999] mt-0.5">{i.detalhe}</span>}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-zinc-500 dark:text-[#888]">
              O código de acesso não foi guardado. Se quiser, apague-o no Supabase, em Access Tokens.
            </p>
            <a href="/login" className="btn-primary w-full flex items-center justify-center py-3">Ir para o login</a>
            <button type="button" onClick={() => setItens(null)} className="w-full text-sm text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white">
              Refazer
            </button>
          </div>
        ) : (
          <form onSubmit={aplicar} className="card p-8 space-y-5">
            <div>
              <label className="label">Código de acesso do Supabase</label>
              <input type="password" className="input" placeholder="sbp_..." value={token}
                onChange={e => setToken(e.target.value)} required autoComplete="off" />
              <p className="text-xs text-zinc-500 dark:text-[#888] mt-1.5">
                Na Vercel: aba Storage, clique no banco e em <strong>Open in Supabase</strong>. Depois abra{' '}
                <a className="underline" href="https://supabase.com/dashboard/account/tokens" target="_blank" rel="noreferrer">Access Tokens</a>{' '}
                e gere um código com <strong>Auth config</strong> e <strong>Project settings</strong> em leitura e escrita.
              </p>
            </div>

            <div>
              <label className="label">Seu e-mail (para entrar no app)</label>
              <input type="email" className="input" placeholder="seu@email.com" value={email}
                onChange={e => setEmail(e.target.value)} required autoComplete="email" />
            </div>
            <div>
              <label className="label">Sua senha</label>
              <input type="password" className="input" placeholder="Pelo menos 8 caracteres" value={senha}
                onChange={e => setSenha(e.target.value)} required minLength={8} autoComplete="new-password" />
            </div>

            <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-[#DDD]">
              <input type="checkbox" checked={outra} onChange={e => setOutra(e.target.checked)} />
              Criar também o login de outra pessoa
            </label>
            {outra && (
              <div className="space-y-4 pl-6">
                <input type="email" className="input" placeholder="E-mail da outra pessoa" value={email2}
                  onChange={e => setEmail2(e.target.value)} required autoComplete="off" />
                <input type="password" className="input" placeholder="Senha dela (8 caracteres ou mais)" value={senha2}
                  onChange={e => setSenha2(e.target.value)} required minLength={8} autoComplete="new-password" />
              </div>
            )}

            <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-[#DDD]">
              <input type="checkbox" checked={comGmail} onChange={e => setComGmail(e.target.checked)} />
              Enviar os e-mails do app pelo meu Gmail (opcional)
            </label>
            {comGmail && (
              <div className="space-y-4 pl-6">
                <input type="email" className="input" placeholder="seu@gmail.com" value={gmail}
                  onChange={e => setGmail(e.target.value)} required autoComplete="off" />
                <input type="password" className="input" placeholder="Senha de app do Google (16 letras)" value={senhaApp}
                  onChange={e => setSenhaApp(e.target.value)} required autoComplete="off" />
              </div>
            )}

            {caixaErro}

            <button type="submit" disabled={carregando} className="btn-primary w-full flex items-center justify-center gap-2 py-3">
              {carregando && <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
              Aplicar configuração
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
