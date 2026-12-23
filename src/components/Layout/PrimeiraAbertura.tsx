'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

// Depois de concluído, não consulta de novo nesta carga do app.
let concluido = false;

/** Enquanto o guia de boas-vindas não for concluído, qualquer tela do app leva de volta a ele. */
export default function PrimeiraAbertura() {
  const router = useRouter();

  useEffect(() => {
    if (concluido) return;
    supabase.from('configuracoes').select('valor').eq('chave', 'boas_vindas_concluida').maybeSingle()
      .then(({ data, error }) => {
        // Sem conseguir ler o banco não dá para afirmar que o guia ficou pela metade.
        if (error) return;
        if (data) concluido = true;
        else router.replace('/boas-vindas');
      });
  }, [router]);

  return null;
}
