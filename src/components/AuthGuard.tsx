'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { precisaSegundaEtapa } from '@/components/Auth/CodigoDuasEtapas';

// Fica no layout das telas do app, que não remonta ao navegar: a sessão é
// conferida uma vez por abertura, e depois só o fim da sessão é observado.
export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [verificando, setVerificando] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      // Senha certa sem o código da verificação em duas etapas não entra: o banco
      // recusaria os dados de qualquer jeito (schema.sql), e a tela ficaria vazia.
      const sair = !data.session || await precisaSegundaEtapa();
      // A abertura animada (Intro.tsx) cobre esta espera e some agora.
      window.fimIntro?.();
      if (sair) router.replace('/login');
      else setVerificando(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_evento, session) => {
      if (!session) router.replace('/login');
    });

    return () => listener.subscription.unsubscribe();
  }, [router]);

  if (verificando) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-[#131316]">
        <div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return <>{children}</>;
}
