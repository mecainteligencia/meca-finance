'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase';

// O AppLayout é montado por página, então este guard remonta a cada navegação.
// Sem lembrar que a sessão já foi validada, toda troca de aba escondia a tela
// atrás do spinner enquanto o getSession() ia e voltava.
let sessaoValidada = false;

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [verificando, setVerificando] = useState(!sessaoValidada);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session && pathname !== '/login') {
        sessaoValidada = false;
        router.replace('/login');
      } else {
        sessaoValidada = true;
        setVerificando(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!session && pathname !== '/login') {
        sessaoValidada = false;
        router.replace('/login');
      }
    });

    return () => listener.subscription.unsubscribe();
  }, [pathname, router]);

  if (verificando) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-[#0c0c0f]">
        <div className="w-8 h-8 border-2 border-[#B5ED7A]/20 border-t-[#B5ED7A] rounded-full animate-spin" />
      </div>
    );
  }

  return <>{children}</>;
}
