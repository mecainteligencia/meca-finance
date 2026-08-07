'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2, FileSpreadsheet, Camera } from 'lucide-react';
import AppLayout from '@/components/Layout/AppLayout';
import ImportWizard from '@/components/Importar/ImportWizard';
import ImageImport from '@/components/Importar/ImageImport';
import DeduplicarPanel from '@/components/Importar/DeduplicarPanel';
import { supabase } from '@/lib/supabase';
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

  useEffect(() => {
    Promise.all([
      supabase.from('categorias').select('*').order('nome'),
      supabase.from('metodos_pagamento').select('*').order('nome'),
      supabase.from('origens_receita').select('*').order('nome'),
    ]).then(([{ data: cats }, { data: mets }, { data: origs }]) => {
      setCategorias((cats ?? []) as Categoria[]);
      setMetodos((mets ?? []) as MetodoPagamento[]);
      setOrigens((origs ?? []) as OrigemReceita[]);
      setCarregando(false);
    });
  }, []);

  return (
    <div className="flex flex-col gap-6 p-5 lg:p-8 max-w-3xl w-full mx-auto">
        {/* Abas */}
        <div className="flex gap-1 p-1 bg-zinc-100 dark:bg-[#18181B] border border-zinc-200 dark:border-white/5 rounded-2xl w-fit">
          <button
            onClick={() => setAba('imagem')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
              aba === 'imagem' ? 'text-[#131316]' : 'text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/5'
            }`}
            style={aba === 'imagem' ? { background: '#B5ED7A', boxShadow: '0 0 16px rgba(181,237,122,0.3)' } : {}}
          >
            <Camera size={15} /> Foto / Imagem
          </button>
          <button
            onClick={() => setAba('csv')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
              aba === 'csv' ? 'text-[#131316]' : 'text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/5'
            }`}
            style={aba === 'csv' ? { background: '#B5ED7A', boxShadow: '0 0 16px rgba(181,237,122,0.3)' } : {}}
          >
            <FileSpreadsheet size={15} /> Arquivo CSV
          </button>
        </div>

        {carregando ? (
          <div className="h-64 flex items-center justify-center">
            <div className="w-8 h-8 border-2 border-[#B5ED7A]/20 border-t-[#B5ED7A] rounded-full animate-spin" />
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
    <AppLayout>
      <Suspense fallback={<div className="h-64 flex items-center justify-center"><div className="w-8 h-8 border-2 border-[#B5ED7A]/20 border-t-[#B5ED7A] rounded-full animate-spin" /></div>}>
        <ImportarContent />
      </Suspense>
    </AppLayout>
  );
}
