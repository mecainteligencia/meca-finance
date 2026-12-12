'use client';

import { useEffect, useState } from 'react';
import { Plug, Copy, Check } from 'lucide-react';

// Passo a passo do conector MCP (src/app/api/mcp). A conexão começa no app da IA;
// o Financeiro só mostra o login e a tela "Permitir" (src/app/oauth/consent).
const PASSOS = {
  Claude: {
    site: 'claude.ai',
    passos: [
      'No Claude (site ou app de computador), abra Configurações > Conectores e escolha "Adicionar conector personalizado".',
      'Dê o nome Financeiro e cole o endereço acima.',
      'Clique em Conectar. Abre o login do Financeiro: entre com o seu usuário.',
    ],
    obs: 'Adicionado uma vez, o conector aparece também no app do Claude no celular. O plano gratuito aceita um conector próprio.',
  },
  ChatGPT: {
    site: 'chatgpt.com',
    passos: [
      'No ChatGPT, abra Configurações > Apps e Conectores. Em alguns planos é preciso ligar antes o Modo desenvolvedor, em Configurações avançadas.',
      'Crie um conector com o nome Financeiro e cole o endereço acima.',
      'Ao conectar, abre o login do Financeiro: entre com o seu usuário.',
    ],
    obs: 'Em alguns planos o ChatGPT só consegue consultar, sem lançar.',
  },
} as const;

type Ia = keyof typeof PASSOS;

export default function ConectorIA() {
  const [endereco, setEndereco] = useState('');
  const [ia, setIa] = useState<Ia>('Claude');
  const [copiado, setCopiado] = useState(false);
  const guia = PASSOS[ia];

  useEffect(() => { setEndereco(`${window.location.origin}/api/mcp`); }, []);

  async function copiar() {
    await navigator.clipboard.writeText(endereco);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }

  return (
    <div className="card p-6 space-y-5">
      <div className="flex items-center gap-2">
        <span className="p-2 rounded-xl bg-primary/10"><Plug size={16} className="text-primary" /></span>
        <div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-white">Usar pelo Claude ou pelo ChatGPT</p>
          <p className="text-xs text-zinc-500">
            Converse no app da IA, com o seu plano dela. Ela consulta e lança no Financeiro sem gastar a chave de IA do app.
          </p>
        </div>
      </div>

      <div>
        <label className="label">Endereço do conector</label>
        <div className="flex items-center gap-2">
          <input
            readOnly
            value={endereco}
            onFocus={e => e.target.select()}
            className="flex-1 min-w-0 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#18181B] px-3 py-2.5 text-xs font-mono text-zinc-600 dark:text-zinc-300"
          />
          <button
            onClick={copiar}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-primary px-3.5 py-2.5 text-sm font-semibold text-[#131316] transition-colors hover:brightness-95"
          >
            {copiado ? <Check size={16} /> : <Copy size={16} />}
            {copiado ? 'Copiado' : 'Copiar'}
          </button>
        </div>
      </div>

      <div>
        <div className="inline-flex gap-1 p-1 mb-3 rounded-xl bg-zinc-100 dark:bg-white/5">
          {(Object.keys(PASSOS) as Ia[]).map(nome => (
            <button
              key={nome}
              onClick={() => setIa(nome)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                ia === nome ? 'bg-white dark:bg-[#27272A] text-zinc-900 dark:text-white shadow-sm' : 'text-zinc-500 dark:text-[#888]'
              }`}
            >
              {nome}
            </button>
          ))}
        </div>
        <ol className="space-y-2 text-sm text-zinc-700 dark:text-[#B8B8B8]">
          {[...guia.passos, `Na tela de autorização, confira se o pedido vem de ${guia.site} e aperte Permitir.`].map((p, i) => (
            <li key={i} className="flex gap-3">
              <span className="flex items-center justify-center w-5 h-5 mt-0.5 rounded-full bg-primary/15 text-[11px] font-bold text-zinc-900 dark:text-primary shrink-0">{i + 1}</span>
              <span>{p}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-zinc-500">{guia.obs}</p>
      </div>

      <p className="text-xs text-zinc-400 border-t border-zinc-200 dark:border-white/5 pt-4">
        Depois é só escrever no app da IA, por exemplo: &quot;lança 45 reais de farmácia no Nubank&quot; ou &quot;quanto gastei com mercado este mês?&quot;.
        Para desligar, remova o conector no app da IA.
      </p>
    </div>
  );
}
