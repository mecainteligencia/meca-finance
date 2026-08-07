'use client';

import { useState, useEffect } from 'react';
import { supabase } from './supabase';

/** Exibido enquanto ninguém cadastrou os membros em Configurações > Personalização. */
export const MEMBROS_PADRAO = ['Pessoa 1', 'Pessoa 2'];

export function parseMembros(valor: string | null | undefined): string[] {
  const lista = (valor ?? '').split(',').map(s => s.trim()).filter(Boolean);
  return lista.length ? lista : MEMBROS_PADRAO;
}

/**
 * Detecta se a edição da lista foi a renomeação de UM membro — o único caso em
 * que faz sentido reescrever o `criado_por` das transações antigas.
 *
 * Deliberadamente conservador: só compara posição a posição, e desiste em
 * qualquer situação ambígua. O custo de um falso positivo é reescrever o
 * histórico da pessoa errada, então na dúvida não renomeia nada:
 *
 * - tamanhos diferentes  → alguém foi adicionado ou removido, não renomeado
 * - nenhuma diferença    → só mudou outro campo do formulário
 * - 2+ diferenças        → provável reordenação ("Ana,Léo" → "Léo,Ana"), que
 *                          posição a posição pareceria uma troca de nomes e
 *                          inverteria o histórico das duas pessoas
 * - nome já existente    → fundiria dois membros num só
 */
export function detectarRenomeacao(
  anterior: string[],
  novo: string[],
): { de: string; para: string } | null {
  if (anterior.length !== novo.length) return null;

  const diferencas = anterior
    .map((nome, i) => ({ de: nome, para: novo[i] }))
    .filter(d => d.de !== d.para);

  if (diferencas.length !== 1) return null;

  const { de, para } = diferencas[0];
  if (!de || !para || anterior.includes(para)) return null;

  return { de, para };
}

/**
 * Cache em memória (módulo). Os formulários que usam a lista remontam a cada
 * navegação, e sem isso cada um reconsultaria o Supabase. Mesmo motivo do cache
 * em personalizacao-store.ts.
 */
let cache: string[] | null = null;

export function setMembrosCache(membros: string[]): void {
  cache = membros;
}

/** Membros da família, para o seletor "quem lançou". */
export function useMembros(): string[] {
  const [membros, setMembros] = useState<string[]>(cache ?? MEMBROS_PADRAO);

  useEffect(() => {
    if (cache) return;
    supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'membros')
      .maybeSingle()
      .then(({ data }) => {
        cache = parseMembros(data?.valor);
        setMembros(cache);
      });
  }, []);

  return membros;
}
