'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, FileSpreadsheet, LayoutDashboard } from 'lucide-react';
import AuthGuard from '@/components/AuthGuard';
import PersonalizacaoForm from '@/components/Gerenciar/PersonalizacaoForm';
import SeletorTema from '@/components/Configuracoes/SeletorTema';
import MetodosManager from '@/components/Gerenciar/MetodosManager';
import CategoriasManager from '@/components/Gerenciar/CategoriasManager';
import AIConfigForm from '@/components/Gerenciar/AIConfigForm';
import NotificacoesConfig from '@/components/Configuracoes/NotificacoesConfig';
import { supabase } from '@/lib/supabase';

// Guia da primeira abertura (PrimeiraAbertura leva para cá e traz de volta até
// ele ser concluído). Cada passo é a mesma tela de Configurações; o guia não se
// pula, mas cada passo pode seguir em branco com Próximo.
const PASSOS = [
  {
    titulo: 'Quem usa o app',
    texto: 'Dê um nome ao app e cadastre quem vai lançar gastos. Toque em Salvar antes de seguir.',
    Tela: PersonalizacaoForm,
  },
  {
    titulo: 'Cor do app',
    texto: 'Escolha o tema deste aparelho.',
    Tela: SeletorTema,
  },
  {
    titulo: 'Contas e cartões',
    texto: 'Cadastre suas contas e cartões. Nos cartões, informe o dia em que a fatura fecha e o dia em que vence.',
    Tela: MetodosManager,
  },
  {
    titulo: 'Categorias',
    texto: 'Para onde vai o dinheiro: mercado, moradia, transporte. Sem elas, o extrato importado fica sem classificação. Se quiser, já defina quanto pode gastar em cada uma por mês.',
    Tela: CategoriasManager,
  },
  {
    titulo: 'Inteligência artificial (opcional)',
    texto: 'Com uma chave de IA, o app sugere categorias, lê fotos de comprovante e responde no chat. Sem ela, todo o resto funciona. Também dá para conectar o seu Claude ou ChatGPT ao app, sem chave: o passo a passo está no README.',
    Tela: AIConfigForm,
  },
  {
    titulo: 'Lembretes',
    texto: 'Ative para ser avisado antes de uma conta vencer. Vale para este aparelho; cada pessoa ativa no seu.',
    Tela: NotificacoesConfig,
  },
] as const;

export default function BoasVindasPage() {
  const router = useRouter();
  const [passo, setPasso] = useState(0);
  const total = PASSOS.length + 1; // + o passo final, do primeiro extrato
  const final = passo === PASSOS.length;

  async function concluir(destino: string) {
    // Mesmo se a gravação falhar, segue: o guia só reaparece se não houver conta cadastrada.
    await supabase.from('configuracoes').upsert(
      { chave: 'boas_vindas_concluida', valor: new Date().toISOString(), updated_at: new Date().toISOString() },
      { onConflict: 'chave' },
    );
    router.replace(destino);
  }

  const { titulo, texto, Tela } = final
    ? { titulo: 'Primeiro extrato', texto: 'Importe o extrato do banco ou a fatura do cartão (CSV ou OFX) e o app já categoriza os gastos. Dá para fazer depois, em Importar.', Tela: null }
    : PASSOS[passo];

  const link = 'text-sm text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white transition-colors';

  return (
    <AuthGuard>
      <div className="min-h-screen px-4 py-8 lg:py-12">
        <div className="mx-auto w-full max-w-3xl space-y-6">
          <div className="flex items-center justify-between gap-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-[#888]">
              Boas-vindas · passo {passo + 1} de {total}
            </p>
          </div>

          {/* Barra de progresso */}
          <div className="flex gap-1.5">
            {Array.from({ length: total }, (_, i) => (
              <div key={i} className={`h-1 flex-1 rounded-full ${i <= passo ? 'bg-primary' : 'bg-zinc-200 dark:bg-white/10'}`} />
            ))}
          </div>

          <div>
            <h1 className="text-2xl font-bold text-zinc-900 dark:text-white">{titulo}</h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-[#B8B8B8]">{texto}</p>
            <p className="mt-1 text-xs text-zinc-500 dark:text-[#888]">Tudo o que você preencher aqui pode ser editado depois, em Configurações.</p>
          </div>

          {Tela ? <Tela /> : (
            <div className="card p-6 flex flex-col sm:flex-row gap-3">
              <button type="button" onClick={() => concluir('/importar?tab=csv')} className="btn-primary flex items-center justify-center gap-2 py-3 flex-1">
                <FileSpreadsheet size={16} /> Importar extrato
              </button>
              <button type="button" onClick={() => concluir('/dashboard')} className="btn-ghost flex items-center justify-center gap-2 py-3 flex-1 border border-zinc-200 dark:border-white/10">
                <LayoutDashboard size={16} /> Ir para o início
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-4 pb-8">
            {passo > 0
              ? <button type="button" onClick={() => setPasso(p => p - 1)} className={`flex items-center gap-1.5 ${link}`}><ArrowLeft size={15} /> Voltar</button>
              : <span />}
            {!final && (
              <button type="button" onClick={() => setPasso(p => p + 1)} className="btn-primary flex items-center gap-2 py-2.5 px-5">
                Próximo <ArrowRight size={15} />
              </button>
            )}
          </div>
        </div>
      </div>
    </AuthGuard>
  );
}
