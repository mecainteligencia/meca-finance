'use client';

import { useState, useEffect } from 'react';
import { CreditCard, LayoutGrid } from 'lucide-react';
import InvoiceView from '@/components/Cartoes/InvoiceView';
import CardsOverview from '@/components/Cartoes/CardsOverview';
import CardProjection from '@/components/Cartoes/CardProjection';
import { supabase, buscarTudo } from '@/lib/supabase';
import type { MetodoPagamento } from '@/types';

export default function CartoesPage() {
  const [cartoes, setCartoes] = useState<MetodoPagamento[]>([]);
  const [cartaoAtivo, setCartaoAtivo] = useState<MetodoPagamento | null>(null);
  const [loading, setLoading] = useState(true);
  const [aba, setAba] = useState<'geral' | 'detalhe'>('geral');

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('metodos_pagamento')
        .select('*')
        .eq('tipo', 'cartao_credito')
        .order('nome');
      const lista = (data ?? []) as MetodoPagamento[];
      // Quem tem mais gasto nas faturas a partir deste mês vem primeiro; sem gasto, por último.
      const h = new Date();
      const inicio = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-01`;
      const { data: tx } = await buscarTudo<{ metodo_pagamento_id: string; valor: number }>((de, ate) => supabase
        .from('transacoes')
        .select('metodo_pagamento_id, valor')
        .in('metodo_pagamento_id', lista.map(c => c.id))
        .lt('valor', 0)
        .gte('data_fatura', inicio)
        .order('id')
        .range(de, ate));
      const gasto: Record<string, number> = {};
      for (const t of tx ?? []) gasto[t.metodo_pagamento_id] = (gasto[t.metodo_pagamento_id] ?? 0) - Number(t.valor);
      lista.sort((a, b) => (gasto[b.id] ?? 0) - (gasto[a.id] ?? 0));
      setCartoes(lista);
      if (lista.length > 0) setCartaoAtivo(lista[0]);
      setLoading(false);
    })();
  }, []);

  return (
    <div className="flex flex-col gap-6 p-5 lg:p-8 max-w-4xl w-full mx-auto">
      {loading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
        </div>
      ) : cartoes.length === 0 ? (
        <div className="text-center py-20 text-zinc-500">
          <CreditCard size={40} className="mx-auto mb-3 opacity-30" />
          <p>Nenhum cartão de crédito cadastrado</p>
          <p className="text-sm mt-1">Adicione em Configurações → Cartões & Contas</p>
        </div>
      ) : (
        <>
          {/* Abas */}
          <div className="flex gap-1 p-1 bg-zinc-100 dark:bg-[#18181B] border border-zinc-200 dark:border-white/5 rounded-2xl w-fit">
            {([
              { id: 'geral', icon: LayoutGrid, label: 'Visão Geral' },
              { id: 'detalhe', icon: CreditCard, label: 'Detalhe por Cartão' },
            ] as const).map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                onClick={() => setAba(id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                  aba === id ? 'text-[#131316]' : 'text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/5'
                }`}
                style={aba === id ? { background: 'rgb(var(--cor-primaria))', boxShadow: '0 0 16px rgb(var(--cor-primaria)/0.3)' } : {}}
              >
                <Icon size={15} /> {label}
              </button>
            ))}
          </div>

          {aba === 'geral' ? (
            <div className="animate-fade-in">
              <CardsOverview cartoes={cartoes} onAbrirCartao={c => { setCartaoAtivo(c); setAba('detalhe'); }} />
            </div>
          ) : (
            <div className="animate-fade-in space-y-6">
              {/* Seletor de cartões */}
              <div className="flex gap-2 flex-wrap">
                {cartoes.map(c => (
                  <button
                    key={c.id}
                    onClick={() => setCartaoAtivo(c)}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition-all duration-150 ${
                      cartaoAtivo?.id === c.id
                        ? 'border-primary/40 text-[#131316]'
                        : 'bg-zinc-100 dark:bg-[#18181B] border-zinc-200 dark:border-white/5 text-zinc-600 dark:text-[#B8B8B8] hover:dark:border-primary/20 hover:dark:text-white'
                    }`}
                    style={cartaoAtivo?.id === c.id ? { background: 'rgb(var(--cor-primaria))', boxShadow: '0 0 20px rgb(var(--cor-primaria)/0.25)' } : {}}
                  >
                    <CreditCard size={15} />
                    {c.nome}
                  </button>
                ))}
              </div>

              {cartaoAtivo && <CardProjection cartao={cartaoAtivo} />}
              {cartaoAtivo && <InvoiceView cartao={cartaoAtivo} />}
            </div>
          )}
        </>
      )}
    </div>
  );
}
