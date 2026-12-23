'use client';

import { useEffect, useState } from 'react';
import { Loader2, UserPlus } from 'lucide-react';
import { apiFetch } from '@/lib/api-fetch';

interface Pessoa { id: string; email: string; ultimoAcesso: string | null }

export default function PessoasComAcesso() {
  const [pessoas, setPessoas] = useState<Pessoa[] | null>(null);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');

  async function carregar() {
    const r = await apiFetch('/api/acessos');
    if (r.ok) setPessoas((await r.json()).pessoas);
  }
  useEffect(() => { carregar(); }, []);

  async function chamar(metodo: string, corpo: object, sucesso: string) {
    setAviso('');
    setOcupado(true);
    const r = await apiFetch('/api/acessos', { method: metodo, body: JSON.stringify(corpo) });
    setOcupado(false);
    setAviso(r.ok ? sucesso : (await r.json()).error);
    if (r.ok) await carregar();
    return r.ok;
  }

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    if (await chamar('POST', { email, senha }, `Pronto: ${email} já pode entrar com essa senha.`)) { setEmail(''); setSenha(''); }
  }

  function trocarSenha(p: Pessoa) {
    const nova = prompt(`Nova senha para ${p.email} (8 caracteres ou mais):`);
    if (nova) chamar('PATCH', { id: p.id, senha: nova }, `Senha de ${p.email} trocada.`);
  }

  function tirar(p: Pessoa) {
    if (confirm(`Tirar o acesso de ${p.email}? Essa pessoa não vai mais conseguir entrar.`)) {
      chamar('DELETE', { id: p.id }, `Acesso de ${p.email} removido.`);
    }
  }

  const link = 'text-xs underline text-zinc-500 dark:text-[#999] hover:text-zinc-900 dark:hover:text-white disabled:opacity-50';

  return (
    <div className="card p-5 lg:p-6 border border-zinc-200 dark:border-white/5">
      <h2 className="font-display font-semibold text-zinc-900 dark:text-zinc-100">Pessoas com acesso</h2>
      <p className="text-sm text-zinc-600 dark:text-[#B8B8B8] mt-0.5">
        Só entra quem está nesta lista. Alguém esqueceu a senha? Troque aqui por uma nova e avise a pessoa.
        Se aparecer um e-mail que você não conhece, tire o acesso.
      </p>

      {!pessoas ? <div className="h-16 mt-4 animate-pulse" /> : (
        <ul className="mt-4 divide-y divide-zinc-200 dark:divide-white/5">
          {pessoas.map(p => (
            <li key={p.id} className="py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="text-sm text-zinc-800 dark:text-zinc-200 flex-1 min-w-0 truncate">{p.email}</span>
              <span className="text-xs text-zinc-500 dark:text-[#888]">
                {p.ultimoAcesso ? `entrou em ${new Date(p.ultimoAcesso).toLocaleDateString('pt-BR')}` : 'ainda não entrou'}
              </span>
              <button onClick={() => trocarSenha(p)} disabled={ocupado} className={link}>Trocar senha</button>
              {pessoas.length > 1 && <button onClick={() => tirar(p)} disabled={ocupado} className={link}>Tirar acesso</button>}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={adicionar} className="mt-4 flex flex-wrap gap-2">
        <input type="email" className="input flex-1 min-w-[12rem]" placeholder="E-mail da pessoa" value={email}
          onChange={e => setEmail(e.target.value)} required autoComplete="off" />
        <input type="password" className="input flex-1 min-w-[10rem]" placeholder="Senha (8 ou mais)" value={senha}
          onChange={e => setSenha(e.target.value)} required minLength={8} autoComplete="new-password" />
        <button type="submit" disabled={ocupado}
          className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold bg-primary text-[#131316] hover:brightness-95 disabled:opacity-60">
          {ocupado ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
          Dar acesso
        </button>
      </form>

      {aviso && <p className="mt-3 text-sm text-zinc-700 dark:text-[#DDD]">{aviso}</p>}
    </div>
  );
}
