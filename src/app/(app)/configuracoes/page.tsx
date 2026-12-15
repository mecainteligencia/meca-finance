'use client';

import { Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { CreditCard, Tag, Sparkles, Bell, Brush, ArrowLeftRight, Download, ShieldCheck, ChevronRight, ChevronLeft, Landmark } from 'lucide-react';
import MetodosManager from '@/components/Gerenciar/MetodosManager';
import CategoriasManager from '@/components/Gerenciar/CategoriasManager';
import AIConfigForm from '@/components/Gerenciar/AIConfigForm';
import PersonalizacaoForm from '@/components/Gerenciar/PersonalizacaoForm';
import ContasInternasManager from '@/components/Gerenciar/ContasInternasManager';
import NotificacoesConfig from '@/components/Configuracoes/NotificacoesConfig';
import MeusDados from '@/components/Configuracoes/MeusDados';
import Seguranca from '@/components/Configuracoes/Seguranca';
import SeletorTema from '@/components/Configuracoes/SeletorTema';
import ConectorIA from '@/components/Configuracoes/ConectorIA';
import OpenFinanceConfig from '@/components/Configuracoes/OpenFinanceConfig';
import { useTelaGrande } from '@/lib/useTelaGrande';

type Aba = 'cartoes' | 'categorias' | 'open-finance' | 'ia' | 'notificacoes' | 'personalizacao' | 'contas-internas' | 'dados' | 'seguranca';
type Item = { id: Aba; label: string; icon: typeof CreditCard };

const grupos: { titulo: string; itens: Item[] }[] = [
  { titulo: 'Dinheiro', itens: [
    { id: 'cartoes', label: 'Cartões & contas', icon: CreditCard },
    { id: 'open-finance', label: 'Open Finance', icon: Landmark },
    { id: 'categorias', label: 'Categorias & orçamento', icon: Tag },
    { id: 'contas-internas', label: 'Contas internas', icon: ArrowLeftRight },
  ] },
  { titulo: 'App', itens: [
    { id: 'ia', label: 'IA e conectores', icon: Sparkles },
    { id: 'notificacoes', label: 'Notificações', icon: Bell },
    { id: 'personalizacao', label: 'Personalização', icon: Brush },
  ] },
  { titulo: 'Conta', itens: [
    { id: 'seguranca', label: 'Segurança', icon: ShieldCheck },
    { id: 'dados', label: 'Meus dados', icon: Download },
  ] },
];
const itens = grupos.flatMap(g => g.itens);

function ConfiguracoesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const telaGrande = useTelaGrande();
  const editParam = searchParams.get('edit');

  // A seção vive no endereço (?tab=): o voltar do celular sai dela e volta à lista.
  // No celular, sem seção, a tela é a lista; no computador, a lista fica ao lado.
  const escolhida = itens.find(i => i.id === searchParams.get('tab'));
  const atual = escolhida ?? (telaGrande ? itens[0] : undefined);

  function abrir(id: Aba) {
    const url = `/configuracoes?tab=${id}`;
    if (telaGrande) router.replace(url);
    else router.push(url);
  }

  return (
    <div className="p-5 lg:p-8 w-full mx-auto max-w-3xl lg:max-w-6xl 2xl:max-w-7xl lg:grid lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-8 lg:items-start">
      {/* Lista agrupada */}
      <nav className={`${atual && !telaGrande ? 'hidden' : 'flex'} flex-col gap-5 lg:sticky lg:top-0`}>
        <h1 className="lg:hidden text-xl font-display font-bold text-zinc-900 dark:text-white">Configurações</h1>
        {grupos.map(g => (
          <div key={g.titulo}>
            <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-[#666]">{g.titulo}</p>
            <div className="card p-1.5 flex flex-col gap-0.5">
              {g.itens.map(({ id, label, icon: Icon }) => {
                const ativo = telaGrande && atual?.id === id;
                return (
                  <button
                    key={id}
                    onClick={() => abrir(id)}
                    aria-current={ativo ? 'page' : undefined}
                    className={`w-full flex items-center gap-3 px-3 py-3 lg:py-2.5 rounded-xl text-sm font-medium text-left transition-colors ${
                      ativo
                        ? 'bg-primary/15 text-zinc-900 dark:text-primary'
                        : 'text-zinc-700 dark:text-[#B8B8B8] hover:bg-zinc-100 dark:hover:bg-white/5'
                    }`}
                  >
                    <Icon size={16} className="shrink-0" />
                    <span className="flex-1">{label}</span>
                    <ChevronRight size={15} className="lg:hidden shrink-0 text-zinc-400" />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Seção aberta */}
      {atual && (
        <div key={atual.id} className="min-w-0 animate-fade-in">
          {!telaGrande && (
            <div className="mb-4">
              <button
                onClick={() => router.replace('/configuracoes')}
                className="-ml-1 flex items-center gap-0.5 text-sm font-medium text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white"
              >
                <ChevronLeft size={16} /> Configurações
              </button>
              <h1 className="mt-1 text-xl font-display font-bold text-zinc-900 dark:text-white">{atual.label}</h1>
            </div>
          )}
          {atual.id === 'cartoes' && <MetodosManager />}
          {atual.id === 'open-finance' && <OpenFinanceConfig />}
          {atual.id === 'categorias' && <CategoriasManager initialEditId={editParam} />}
          {atual.id === 'ia' && (
            <div className="space-y-5">
              <ConectorIA />
              <AIConfigForm />
            </div>
          )}
          {atual.id === 'notificacoes' && <NotificacoesConfig />}
          {atual.id === 'personalizacao' && (
            <div className="space-y-5">
              <SeletorTema />
              <PersonalizacaoForm />
            </div>
          )}
          {atual.id === 'contas-internas' && <ContasInternasManager />}
          {atual.id === 'dados' && <MeusDados />}
          {atual.id === 'seguranca' && <Seguranca />}
        </div>
      )}
    </div>
  );
}

export default function ConfiguracoesPage() {
  return (
    <Suspense>
      <ConfiguracoesContent />
    </Suspense>
  );
}
