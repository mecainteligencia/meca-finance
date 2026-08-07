import Sidebar from './Sidebar';
import MobileNav from './MobileNav';
import AuthGuard from '../AuthGuard';
import PaymentAlerts from './PaymentAlerts';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      {/* dvh (com fallback para vh): no navegador móvel a barra de URL encolhe a
          área visível — sem isso o menu ficaria fora da tela. */}
      <div className="flex h-screen supports-[height:100dvh]:h-[100dvh] overflow-hidden bg-zinc-100 dark:bg-[#131316] transition-colors duration-200">
        {/* Ambient glow orbs — visíveis apenas no dark mode */}
        <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
          <div className="absolute top-[-15%] left-[-10%] w-[50%] h-[50%] bg-[#B5ED7A] rounded-full blur-[140px] opacity-[0.04]" />
          <div className="absolute bottom-[-15%] right-[-10%] w-[45%] h-[45%] bg-[#B0DAF8] rounded-full blur-[140px] opacity-[0.04]" />
        </div>

        <Sidebar />
        {/* Coluna: área rolável + menu. O menu ocupa espaço próprio, então o
            conteúdo nunca passa por trás dele — termina exatamente onde ele começa. */}
        <div className="relative z-10 flex-1 flex flex-col min-w-0">
          <main className="flex-1 flex flex-col overflow-y-auto overflow-x-hidden">
            <PaymentAlerts />
            {/* isolate: confina o backdrop-filter dos cards abaixo da barra de alertas */}
            <div className="isolate flex-1 flex flex-col min-h-0">{children}</div>
          </main>
          <MobileNav />
        </div>
      </div>
    </AuthGuard>
  );
}
