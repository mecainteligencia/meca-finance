'use client';

import { useState, useEffect } from 'react';
import { supabase } from './supabase';
import type { Categoria } from '@/types';

/** Cache em memória (módulo), mesmo motivo do cache em membros.ts. */
let cache: boolean | null = null;
/** A consulta em voo, compartilhada: são muitas telas lendo a mesma chave ao carregar. */
let pendente: Promise<boolean> | null = null;

export function setMostrarEmojisCache(mostrar: boolean): void {
  cache = mostrar;
  pendente = null;
}

async function buscar(): Promise<boolean> {
  const { data } = await supabase
    .from('configuracoes')
    .select('valor')
    .eq('chave', 'mostrar_emojis')
    .maybeSingle();
  cache = data?.valor !== '0';
  return cache;
}

function carregar(): Promise<boolean> {
  return (pendente ??= buscar());
}

/** Se os emojis das categorias aparecem na interface. Padrão: sim. */
export function useMostrarEmojis(): boolean {
  const [mostrar, setMostrar] = useState(cache ?? true);

  useEffect(() => {
    if (cache === null) carregar().then(setMostrar);
  }, []);

  return mostrar;
}

/** Rótulo da categoria para contextos só-texto, como <option>, onde não cabe um <span>. */
export function rotuloCategoria(cat: Pick<Categoria, 'nome' | 'icone'>, mostrarEmojis: boolean): string {
  return mostrarEmojis && cat.icone ? `${cat.icone} ${cat.nome}` : cat.nome;
}
