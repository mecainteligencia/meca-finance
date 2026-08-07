'use client';

import { X } from 'lucide-react';
import Portal from '@/components/ui/Portal';
import TransactionForm from './TransactionForm';
import type { Categoria, MetodoPagamento, FiltroMes, OrigemReceita, Transacao } from '@/types';

interface Props {
  open: boolean;
  onClose: () => void;
  categorias: Categoria[];
  metodos: MetodoPagamento[];
  origens: OrigemReceita[];
  filtroMes: FiltroMes;
  onSalvo: () => void;
  transacaoEditar?: Transacao;
  tipoInicial?: 'despesa' | 'receita';
}

export default function TransactionModal({ open, onClose, categorias, metodos, origens, filtroMes, onSalvo, transacaoEditar, tipoInicial }: Props) {
  if (!open) return null;

  function handleSalvo() {
    onSalvo();
    onClose();
  }

  const titulo = transacaoEditar ? 'Editar Transação' : 'Nova Transação';

  return (
    <Portal>
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-4 sm:p-6">
      <div
        className="absolute inset-0 bg-zinc-900/40 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-lg bg-zinc-100 dark:bg-[#18181B] border border-zinc-200 dark:border-white/10 rounded-2xl shadow-2xl animate-slide-up max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-zinc-200 dark:border-white/5">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">{titulo}</h2>
          <button onClick={onClose} className="btn-ghost p-2 rounded-xl">
            <X size={18} />
          </button>
        </div>
        <div className="p-5">
          <TransactionForm
            categorias={categorias}
            metodos={metodos}
            origens={origens}
            filtroMes={filtroMes}
            onSalvo={handleSalvo}
            transacaoEditar={transacaoEditar}
            tipoInicial={tipoInicial}
          />
        </div>
      </div>
    </div>
    </Portal>
  );
}
