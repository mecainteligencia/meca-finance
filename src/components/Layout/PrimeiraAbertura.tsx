'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

// Uma vez por carga do app: quem sair do guia sem concluir não é puxado de volta
// quando o layout remonta ao voltar para as telas.
let verificado = false;

/** Instalação nova (nenhuma conta cadastrada, guia nunca concluído): abre o guia de boas-vindas. */
export default function PrimeiraAbertura() {
  const router = useRouter();

  useEffect(() => {
    if (verificado) return;
    verificado = true;
    Promise.all([
      supabase.from('configuracoes').select('valor').eq('chave', 'boas_vindas_concluida').maybeSingle(),
      supabase.from('metodos_pagamento').select('id', { count: 'exact', head: true }),
    ]).then(([cfg, metodos]) => {
      // Sem conseguir ler o banco não dá para afirmar que é a primeira vez.
      if (cfg.error || metodos.error) return;
      if (!cfg.data && metodos.count === 0) router.replace('/boas-vindas');
    });
  }, [router]);

  return null;
}
