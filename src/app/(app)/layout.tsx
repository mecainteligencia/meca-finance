'use client';

// Layout das telas do app. Fica montado entre as navegações: menu, avisos e a
// checagem de login não são recriados a cada troca de tela, só o conteúdo.
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import Sidebar from '@/components/Layout/Sidebar';
import MobileNav from '@/components/Layout/MobileNav';
import AuthGuard from '@/components/AuthGuard';
import PaymentAlerts from '@/components/Layout/PaymentAlerts';
import AvisosSistema from '@/components/Layout/AvisosSistema';
import PrimeiraAbertura from '@/components/Layout/PrimeiraAbertura';

export default function LayoutApp({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const rolagem = useRef<HTMLElement>(null);

  // A área rolável agora sobrevive à navegação: sem isto, a tela nova abriria
  // na altura em que a anterior estava.
  useEffect(() => { rolagem.current?.scrollTo(0, 0); }, [pathname]);

  return (
    <AuthGuard>
      <PrimeiraAbertura />
      {/* dvh (com fallback para vh): no navegador móvel a barra de URL encolhe a
          área visível — sem isso o menu ficaria fora da tela. */}
      <div className="flex h-screen supports-[height:100dvh]:h-[100dvh] overflow-hidden bg-zinc-100 dark:bg-[#131316] transition-colors duration-200">
        {/* Brilho ambiente nos cantos. Gradiente e não blur(): um filtro de 140px
            numa camada fixa era recalculado a cada quadro da rolagem no celular. */}
        <div
          className="fixed inset-0 pointer-events-none z-0"
          style={{
            background: 'radial-gradient(circle at 15% 10%, rgb(var(--cor-primaria) / 0.05), transparent 40%),'
              + ' radial-gradient(circle at 85% 90%, rgb(176 218 248 / 0.05), transparent 40%)',
          }}
        />

        <Sidebar />
        {/* Coluna: área rolável + menu. O menu ocupa espaço próprio, então o
            conteúdo nunca passa por trás dele — termina exatamente onde ele começa. */}
        <div className="relative z-10 flex-1 flex flex-col min-w-0">
          <main ref={rolagem} className="flex-1 flex flex-col overflow-y-auto overflow-x-hidden">
            <AvisosSistema />
            <PaymentAlerts />
            {/* isolate: nenhum z-index de dentro da tela passa por cima da barra de alertas */}
            <div className="isolate flex-1 flex flex-col min-h-0">{children}</div>
          </main>
          <MobileNav />
        </div>
      </div>
    </AuthGuard>
  );
}
