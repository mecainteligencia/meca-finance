'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Loader2, FileSpreadsheet, Camera, Landmark, RefreshCw } from 'lucide-react';
import ImportWizard from '@/components/Importar/ImportWizard';
import ImageImport from '@/components/Importar/ImageImport';
import DeduplicarPanel from '@/components/Importar/DeduplicarPanel';
import { supabase } from '@/lib/supabase';
import { apiFetch } from '@/lib/api-fetch';
import type { Categoria, MetodoPagamento, OrigemReceita } from '@/types';

type Aba = 'csv' | 'imagem';

function ImportarContent() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab') as Aba | null;
  const [aba, setAba] = useState<Aba>(tabParam === 'csv' ? 'csv' : 'imagem');
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [metodos, setMetodos] = useState<MetodoPagamento[]>([]);
  const [origens, setOrigens] = useState<OrigemReceita[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [contasPluggy, setContasPluggy] = useState(0);
  const [sincronizandoPluggy, setSincronizandoPluggy] = useState(false);
  const [msgPluggy, setMsgPluggy] = useState('');

  useEffect(() => {
    Promise.all([
      supabase.from('categorias').select('*').order('nome'),
      supabase.from('metodos_pagamento').select('*').order('nome'),
      supabase.from('origens_receita').select('*').order('nome'),
      supabase.from('pluggy_contas').select('id', { count: 'exact', head: true }).eq('ativo', true).not('metodo_pagamento_id', 'is', null),
    ]).then(([{ data: cats }, { data: mets }, { data: origs }, pluggyRes]) => {
      setCategorias((cats ?? []) as Categoria[]);
      setMetodos((mets ?? []) as MetodoPagamento[]);
      setOrigens((origs ?? []) as OrigemReceita[]);
      if (!pluggyRes.error && pluggyRes.count) setContasPluggy(pluggyRes.count);
      setCarregando(false);
    });
  }, []);

  async function sincronizarOpenFinance() {
    setSincronizandoPluggy(true);
    setMsgPluggy('');
    try {
      const res = await apiFetch('/api/pluggy/sync', { method: 'POST', body: '{}' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao sincronizar');
      setMsgPluggy(
        data.inseridas > 0
          ? `${data.inseridas} ${data.inseridas === 1 ? 'lançamento importado' : 'lançamentos importados'}.`
          : 'Tudo em dia — nenhum lançamento novo.',
      );
    } catch (err) {
      setMsgPluggy(err instanceof Error ? err.message : 'Não foi possível sincronizar agora.');
    } finally {
      setSincronizandoPluggy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 p-5 lg:p-8 max-w-3xl w-full mx-auto">
        {contasPluggy > 0 && (
          <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-primary/15 text-zinc-900 dark:text-primary flex items-center justify-center shrink-0">
                <Landmark size={16} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Open Finance conectado ({contasPluggy} {contasPluggy === 1 ? 'conta' : 'contas'})
                </p>
                <p className="text-xs text-zinc-500 dark:text-[#888]">
                  {msgPluggy || 'Puxe automaticamente os últimos lançamentos e saldos dos seus bancos.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/configuracoes?tab=open-finance"
                className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white px-2 py-1.5"
              >
                Configurar
              </Link>
              <button
                onClick={sincronizarOpenFinance}
                disabled={sincronizandoPluggy}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-[#131316] disabled:opacity-50"
                style={{ background: 'rgb(var(--cor-primaria))' }}
              >
                <RefreshCw size={13} className={sincronizandoPluggy ? 'animate-spin' : ''} />
                {sincronizandoPluggy ? 'Sincronizando...' : 'Sincronizar bancos'}
              </button>
            </div>
          </div>
        )}
        {/* Abas */}
        <div className="flex gap-1 p-1 bg-zinc-100 dark:bg-[#18181B] border border-zinc-200 dark:border-white/5 rounded-2xl w-fit">
          <button
            onClick={() => setAba('imagem')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
              aba === 'imagem' ? 'text-[#131316]' : 'text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/5'
            }`}
            style={aba === 'imagem' ? { background: 'rgb(var(--cor-primaria))', boxShadow: '0 0 16px rgb(var(--cor-primaria)/0.3)' } : {}}
          >
            <Camera size={15} /> Foto / Imagem
          </button>
          <button
            onClick={() => setAba('csv')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
              aba === 'csv' ? 'text-[#131316]' : 'text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/5'
            }`}
            style={aba === 'csv' ? { background: 'rgb(var(--cor-primaria))', boxShadow: '0 0 16px rgb(var(--cor-primaria)/0.3)' } : {}}
          >
            <FileSpreadsheet size={15} /> Arquivo (CSV ou OFX)
          </button>
        </div>

        {carregando ? (
          <div className="h-64 flex items-center justify-center">
            <div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
          </div>
        ) : (
          <div className="animate-fade-in space-y-6">
            {aba === 'imagem' && (
              <ImageImport categorias={categorias} metodos={metodos} />
            )}
            {aba === 'csv' && (
              <ImportWizard categorias={categorias} metodos={metodos} origens={origens} />
            )}
            <DeduplicarPanel metodos={metodos} />
          </div>
        )}
    </div>
  );
}

export default function ImportarPage() {
  return (
    <Suspense fallback={<div className="h-64 flex items-center justify-center"><div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" /></div>}>
      <ImportarContent />
    </Suspense>
  );
}
