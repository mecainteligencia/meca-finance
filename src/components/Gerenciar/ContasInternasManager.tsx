'use client';

import { useState, useEffect } from 'react';
import { ArrowLeftRight, Plus, Trash2, Loader2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { extrairContraparte } from '@/lib/contasInternas';

interface Termo {
  id: string;
  termo: string;
}

export default function ContasInternasManager() {
  const [termos, setTermos] = useState<Termo[]>([]);
  const [novo, setNovo] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    supabase
      .from('transferencia_termos')
      .select('id, termo')
      .order('termo')
      .then(({ data }) => {
        setTermos((data ?? []) as Termo[]);
        setCarregando(false);
      });
  }, []);

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');

    // Mesma normalização usada ao aprender um termo na importação de extrato —
    // sem isso um nome digitado com acento/maiúscula nunca casaria com o extrato.
    const termo = extrairContraparte(novo);
    if (termo.length < 3) {
      setErro('Use pelo menos 3 caracteres.');
      return;
    }
    if (termos.some(t => t.termo === termo)) {
      setErro('Essa conta já está na lista.');
      setNovo('');
      return;
    }

    setSalvando(true);
    const { data, error } = await supabase
      .from('transferencia_termos')
      .upsert({ termo }, { onConflict: 'termo' })
      .select('id, termo')
      .single();
    setSalvando(false);

    if (error || !data) {
      setErro('Não foi possível salvar. Tente novamente.');
      return;
    }
    setTermos(prev => [...prev, data as Termo].sort((a, b) => a.termo.localeCompare(b.termo)));
    setNovo('');
  }

  async function remover(id: string) {
    const anterior = termos;
    setTermos(prev => prev.filter(t => t.id !== id));
    const { error } = await supabase.from('transferencia_termos').delete().eq('id', id);
    if (error) {
      setTermos(anterior);
      setErro('Não foi possível remover. Tente novamente.');
    }
  }

  return (
    <div className="card p-6 space-y-5">
      <div className="flex items-center gap-2 pb-2">
        <span className="p-2 rounded-xl bg-[#B5ED7A]/10">
          <ArrowLeftRight size={16} className="text-[#B5ED7A]" />
        </span>
        <div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-white">Contas internas</p>
          <p className="text-xs text-zinc-500">
            Pix/TED entre estas contas é transferência, não receita nem despesa — não entra no total.
          </p>
        </div>
      </div>

      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Use o nome como aparece no extrato. A lista também cresce sozinha: ao marcar uma linha
        como transferência na importação de CSV, o nome é adicionado aqui automaticamente.
      </p>

      <form onSubmit={adicionar} className="flex gap-2">
        <input
          type="text"
          className="input flex-1"
          placeholder="Ex.: nome do titular da outra conta"
          value={novo}
          onChange={e => setNovo(e.target.value)}
        />
        <button
          type="submit"
          disabled={salvando || !novo.trim()}
          className="btn-primary flex items-center gap-1.5 px-4 shrink-0 disabled:opacity-50"
        >
          {salvando ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
          Adicionar
        </button>
      </form>

      {erro && (
        <div className="flex items-center gap-2 p-3 rounded-xl text-xs bg-rose-500/10 border border-rose-500/20 text-rose-700">
          <X size={14} className="shrink-0" />
          <span>{erro}</span>
        </div>
      )}

      {carregando ? (
        <div className="h-24 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-[#B5ED7A]/20 border-t-[#B5ED7A] rounded-full animate-spin" />
        </div>
      ) : termos.length === 0 ? (
        <p className="text-sm text-zinc-500 text-center py-6">
          Nenhuma conta interna cadastrada.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-200 dark:divide-white/5">
          {termos.map(t => (
            <li key={t.id} className="flex items-center justify-between py-2.5">
              <span className="text-sm text-zinc-800 dark:text-zinc-200">{t.termo}</span>
              <button
                type="button"
                onClick={() => remover(t.id)}
                title="Remover"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-500/10 transition-colors"
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
