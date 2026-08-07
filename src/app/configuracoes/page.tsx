'use client';

import { useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { CreditCard, Tag, Sparkles, Bell, Brush, ArrowLeftRight } from 'lucide-react';
import AppLayout from '@/components/Layout/AppLayout';
import MetodosManager from '@/components/Gerenciar/MetodosManager';
import CategoriasManager from '@/components/Gerenciar/CategoriasManager';
import AIConfigForm from '@/components/Gerenciar/AIConfigForm';
import PersonalizacaoForm from '@/components/Gerenciar/PersonalizacaoForm';
import ContasInternasManager from '@/components/Gerenciar/ContasInternasManager';
import NotificacoesConfig from '@/components/Configuracoes/NotificacoesConfig';

type Aba = 'cartoes' | 'categorias' | 'ia' | 'notificacoes' | 'personalizacao' | 'contas-internas';

const abas: { id: Aba; label: string; icon: typeof CreditCard }[] = [
  { id: 'cartoes', label: 'Cartões & Contas', icon: CreditCard },
  { id: 'categorias', label: 'Categorias & Metas', icon: Tag },
  { id: 'ia', label: 'Inteligência (IA)', icon: Sparkles },
  { id: 'notificacoes', label: 'Notificações', icon: Bell },
  { id: 'personalizacao', label: 'Personalização', icon: Brush },
  { id: 'contas-internas', label: 'Contas internas', icon: ArrowLeftRight },
];

function ConfiguracoesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab') as Aba | null;
  const editParam = searchParams.get('edit');

  const [aba, setAba] = useState<Aba>(
    tabParam && abas.some(a => a.id === tabParam) ? tabParam : 'cartoes'
  );

  function mudarAba(id: Aba) {
    setAba(id);
    router.replace('/configuracoes');
  }

  return (
    <div className="flex flex-col gap-6 p-5 lg:p-8 w-full mx-auto max-w-3xl lg:max-w-5xl 2xl:max-w-7xl">
      {/* Abas */}
      <div className="flex gap-1 p-1 bg-zinc-100 dark:bg-[#18181B] border border-zinc-200 dark:border-white/5 rounded-2xl overflow-x-auto">
        {abas.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => mudarAba(id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap transition-all ${
              aba === id ? 'text-[#131316]' : 'text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/5'
            }`}
            style={aba === id ? { background: '#B5ED7A', boxShadow: '0 0 16px rgba(181,237,122,0.3)' } : {}}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>

      {/* Conteúdo */}
      <div className="animate-fade-in">
        {aba === 'cartoes' && <MetodosManager />}
        {aba === 'categorias' && <CategoriasManager initialEditId={editParam} />}
        {aba === 'ia' && <AIConfigForm />}
        {aba === 'notificacoes' && <NotificacoesConfig />}
        {aba === 'personalizacao' && <PersonalizacaoForm />}
        {aba === 'contas-internas' && <ContasInternasManager />}
      </div>
    </div>
  );
}

export default function ConfiguracoesPage() {
  return (
    <AppLayout>
      <Suspense>
        <ConfiguracoesContent />
      </Suspense>
    </AppLayout>
  );
}
