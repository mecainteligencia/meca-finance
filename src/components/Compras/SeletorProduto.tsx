'use client';

import { useState } from 'react';
import { ChevronDown, Check, Plus, Search } from 'lucide-react';
import type { ComprasProduto } from '@/types';

interface Props {
  produtos: ComprasProduto[];
  /** Produto escolhido, ou null quando é produto novo / nada escolhido. */
  produtoId: string | null;
  /** Está no modo "produto novo" (mostra o rótulo mesmo sem nome digitado). */
  novo: boolean;
  onProduto: (id: string) => void;
  /** `nome` vem do que foi digitado na busca (vazio se nada foi digitado).
   *  Ausente = só escolher entre os existentes, sem a opção de criar. */
  onNovo?: (nome: string) => void;
}

/**
 * Escolha de produto com busca. Substitui o <select> nativo: com a lista grande
 * o picker do iOS vira uma roleta sem filtro, impossível de usar na conferência.
 * Abre inline (e não como popover) porque o modal tem scroll próprio.
 */
export default function SeletorProduto({ produtos, produtoId, novo, onProduto, onNovo }: Props) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');

  const selecionado = produtos.find((p) => p.id === produtoId);
  const termo = busca.trim();
  const filtrados = termo
    ? produtos.filter((p) => p.nome.toLowerCase().includes(termo.toLowerCase()))
    : produtos;

  function abrir() {
    setBusca('');
    setAberto((a) => !a);
  }

  function escolher(id: string) {
    onProduto(id);
    setAberto(false);
  }

  function criar() {
    onNovo?.(termo);
    setAberto(false);
  }

  const rotulo = selecionado?.nome ?? (novo ? 'Novo produto' : 'Selecione o produto');

  return (
    <div>
      <button
        onClick={abrir}
        className="input w-full py-1.5 flex items-center justify-between gap-2 text-sm text-left"
      >
        <span className={`truncate ${selecionado || novo ? '' : 'text-zinc-400 dark:text-[#888]'}`}>
          {rotulo}
        </span>
        <ChevronDown
          size={14}
          className={`shrink-0 text-zinc-400 transition-transform ${aberto ? 'rotate-180' : ''}`}
        />
      </button>

      {aberto && (
        <div className="mt-1.5 rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1F2123]">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-zinc-100 dark:border-white/5">
            <Search size={14} className="shrink-0 text-zinc-400" />
            <input
              autoFocus
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar produto..."
              className="flex-1 bg-transparent text-sm outline-none text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#888]"
            />
          </div>

          <div className="max-h-52 overflow-y-auto p-1">
            {onNovo && (
              <button
                onClick={criar}
                className="flex w-full items-center gap-2 px-3 py-2 rounded-lg text-sm text-left
                           text-[#7BA84E] dark:text-[#B5ED7A] hover:bg-[#B5ED7A]/10 transition-colors"
              >
                <Plus size={14} className="shrink-0" />
                <span className="truncate">
                  {termo ? `Criar "${termo}"` : 'Adicionar novo produto'}
                </span>
              </button>
            )}

            {filtrados.map((p) => (
              <button
                key={p.id}
                onClick={() => escolher(p.id)}
                className={`flex w-full items-center justify-between gap-3 px-3 py-2 rounded-lg text-sm text-left transition-colors
                  ${p.id === produtoId
                    ? 'bg-[#B5ED7A]/10 text-zinc-900 dark:text-white font-semibold'
                    : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5'}`}
              >
                <span className="truncate">{p.nome}</span>
                {p.id === produtoId && (
                  <Check size={13} className="shrink-0 text-[#7BA84E] dark:text-[#B5ED7A]" />
                )}
              </button>
            ))}

            {filtrados.length === 0 && (
              <p className="px-3 py-2 text-xs text-zinc-400 dark:text-[#888]">
                Nenhum produto com esse nome.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
