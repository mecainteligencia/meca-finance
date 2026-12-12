'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Plus, LayoutGrid, ListChecks, PenLine, Camera, FileSpreadsheet, X, PanelLeftClose, PanelLeftOpen, MessageSquare, TrendingUp } from 'lucide-react';
import Portal from '@/components/ui/Portal';
import MonthSelector from '@/components/Dashboard/MonthSelector';
import SaldoContas from '@/components/Dashboard/SaldoContas';
import SummaryCards from '@/components/Dashboard/SummaryCards';
import TransactionTable from '@/components/Dashboard/TransactionTable';
import AnnualTable from '@/components/Dashboard/AnnualTable';
import ProjecaoTable from '@/components/Dashboard/ProjecaoTable';
import MonthlyInsight from '@/components/Dashboard/MonthlyInsight';
import TransactionModal from '@/components/TransactionForm/TransactionModal';
import { supabase } from '@/lib/supabase';
import { apiFetch } from '@/lib/api-fetch';
import { mesAtual, formatarMoeda } from '@/lib/dateUtils';
import type { Transacao, Categoria, MetodoPagamento, ResumoDashboard, FiltroMes, OrigemReceita } from '@/types';
import type { InsightMensal } from '@/app/api/analise-mensal/route';
import { confirmar, falhou } from '@/components/ui/confirmar';
import { apagarTransacoes } from '@/lib/pagamentos';
import { useTelaGrande } from '@/lib/useTelaGrande';

function isPagamentoFatura(t: Transacao) {
  return t.descricao.toLowerCase().includes('pagamento de fatura');
}

function mesAnterior(f: FiltroMes): FiltroMes {
  let mes = f.mes - 1, ano = f.ano;
  if (mes < 1) { mes = 12; ano--; }
  return { mes, ano };
}

function buildRange(f: FiltroMes) {
  const inicio = `${f.ano}-${String(f.mes).padStart(2, '0')}-01`;
  const fim = `${f.ano}-${String(f.mes).padStart(2, '0')}-${new Date(f.ano, f.mes, 0).getDate()}`;
  return { inicio, fim };
}

async function fetchResumo(f: FiltroMes): Promise<{ transacoes: Transacao[]; resumo: ResumoDashboard }> {
  const { inicio, fim } = buildRange(f);
  const { data } = await supabase
    .from('transacoes')
    .select('*, categorias(*), metodos_pagamento(*)')
    .gte('data_fatura', inicio)
    .lte('data_fatura', fim)
    .order('data_transacao', { ascending: false });

  const lista = (data ?? []) as Transacao[];
  let saldoAVista = 0, totalFixos = 0, totalVariaveis = 0, totalFaturasCartao = 0;

  for (const t of lista) {
    const isCartao = t.metodos_pagamento?.tipo === 'cartao_credito';
    if (t.valor > 0) {
      if (!isPagamentoFatura(t)) saldoAVista += t.valor;
      continue;
    }
    const abs = Math.abs(t.valor);
    if (isCartao) { totalFaturasCartao += abs; }
    else {
      saldoAVista -= abs;
      if (t.categorias?.tipo_custo === 'fixo') totalFixos += abs;
      else totalVariaveis += abs;
    }
  }

  return { transacoes: lista, resumo: { saldoAVista, totalFixos, totalVariaveis, totalFaturasCartao } };
}

export default function DashboardPage() {
  const router = useRouter();
  const [filtro, setFiltro] = useState<FiltroMes>(mesAtual);
  const [transacoes, setTransacoes] = useState<Transacao[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [metodos, setMetodos] = useState<MetodoPagamento[]>([]);
  const [origens, setOrigens] = useState<OrigemReceita[]>([]);
  const [resumo, setResumo] = useState<ResumoDashboard>({ saldoAVista: 0, totalFixos: 0, totalVariaveis: 0, totalFaturasCartao: 0 });
  const [resumoAnt, setResumoAnt] = useState<ResumoDashboard | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [modalAberto, setModalAberto] = useState(false);
  const [seletorAberto, setSeletorAberto] = useState(false);
  const [transacaoEditar, setTransacaoEditar] = useState<import('@/types').Transacao | undefined>(undefined);
  const [aba, setAba] = useState<'resumo' | 'transacoes' | 'projecao'>('resumo');
  const telaGrande = useTelaGrande();
  // Categoria escolhida na Visão Anual; a tabela remonta ao trocar de aba e já nasce filtrada.
  const [catFiltro, setCatFiltro] = useState<{ id: string; nome: string } | null>(null);

  // Feature 4: análise mensal
  const [insight, setInsight] = useState<InsightMensal | null>(null);
  const [carregandoAnalise, setCarregandoAnalise] = useState(false);

  // Painel lateral de cards (minimizável)
  const [painelAberto, setPainelAberto] = useState(true);

  useEffect(() => {
    if (localStorage.getItem('dashboard-painel') === '0') setPainelAberto(false);
    // Atalho "Novo gasto" do ícone do app (manifest): abre o formulário direto.
    // Lido do window e não do useSearchParams, que exigiria um Suspense na página.
    if (new URLSearchParams(window.location.search).has('novo')) {
      setModalAberto(true);
      router.replace('/dashboard');
    }
  }, [router]);

  function togglePainel() {
    setPainelAberto(prev => {
      localStorage.setItem('dashboard-painel', prev ? '0' : '1');
      return !prev;
    });
  }

  useEffect(() => {
    Promise.all([
      supabase.from('categorias').select('*').order('nome'),
      supabase.from('metodos_pagamento').select('*').order('nome'),
      supabase.from('origens_receita').select('*').order('nome'),
    ]).then(([{ data: cats }, { data: mets }, { data: origs }]) => {
      setCategorias((cats ?? []) as Categoria[]);
      setMetodos((mets ?? []) as MetodoPagamento[]);
      setOrigens((origs ?? []) as OrigemReceita[]);
    });
  }, []);

  const carregar = useCallback(async () => {
    setLoading(true);
    const [atual, anterior] = await Promise.all([
      fetchResumo(filtro),
      fetchResumo(mesAnterior(filtro)),
    ]);
    setTransacoes(atual.transacoes);
    setResumo(atual.resumo);
    setResumoAnt(anterior.resumo);
    setLoading(false);
    return { transacoes: atual.transacoes, resumo: atual.resumo, resumoAnt: anterior.resumo };
  }, [filtro]);

  // Carrega ou gera análise mensal quando muda o mês
  const carregarAnalise = useCallback(async (resumoAtual: ResumoDashboard, resumoAnterior: ResumoDashboard, transacoesDoMes: Transacao[]) => {
    const chave = `analise_mensal_${filtro.ano}_${String(filtro.mes).padStart(2, '0')}`;

    // Verifica cache no banco
    const { data: cached } = await supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', chave)
      .maybeSingle(); // mês sem análise guardada é o caso comum, não erro

    if (cached?.valor) {
      try { setInsight(JSON.parse(cached.valor)); } catch { /* cache inválido */ }
      return;
    }

    // Sem cache: gera via IA
    const totalGastos = resumoAtual.totalFixos + resumoAtual.totalVariaveis + resumoAtual.totalFaturasCartao;
    if (totalGastos === 0) return; // mês sem gastos, não gera análise

    setCarregandoAnalise(true);
    setInsight(null);

    // Monta top categorias a partir das transações do mês
    const gastosPorCategoria: Record<string, { nome: string; valor: number }> = {};
    for (const t of transacoesDoMes) {
      if (t.valor >= 0 || !t.categorias) continue;
      const id = t.categoria_id ?? '';
      if (!gastosPorCategoria[id]) gastosPorCategoria[id] = { nome: t.categorias.nome, valor: 0 };
      gastosPorCategoria[id].valor += Math.abs(t.valor);
    }
    const topCategorias = Object.values(gastosPorCategoria)
      .sort((a, b) => b.valor - a.valor)
      .slice(0, 5);

    try {
      const res = await apiFetch('/api/analise-mensal', {
        method: 'POST',
        body: JSON.stringify({
          mes: filtro.mes,
          ano: filtro.ano,
          resumo: resumoAtual,
          resumoAnterior,
          topCategorias,
        }),
      });
      if (res.ok) {
        const { insight: dados } = await res.json();
        setInsight(dados);
      }
    } catch { /* silencioso */ }

    setCarregandoAnalise(false);
  }, [filtro]);

  useEffect(() => {
    setInsight(null);
    setCarregandoAnalise(false);
    carregar().then(dados => {
      if (dados) carregarAnalise(dados.resumo, dados.resumoAnt, dados.transacoes);
    });
  }, [carregar, carregarAnalise]);

  async function excluirTransacao(t: Transacao) {
    if (t.grupo_parcela) {
      if (!await confirmar(`"${t.descricao}" é parcelada (${t.parcela_num}/${t.parcela_total}). Excluir TODAS as parcelas?`)) return;
      await falhou(await apagarTransacoes('grupo_parcela', [t.grupo_parcela]), 'excluir');
    } else {
      if (!await confirmar('Excluir esta transação?')) return;
      await falhou(await apagarTransacoes('id', [t.id]), 'excluir');
    }
    carregar();
  }

  /** Troca a categoria de várias transações de uma vez (usado ao dividir categorias). */
  async function moverCategoria(ids: string[], categoriaId: string) {
    // Parcelamento é uma compra só: deixar a parcela 3 numa categoria e a 4 em outra
    // seria incoerente, então as irmãs de outros meses vêm junto — avisando antes.
    let alvoIds = ids;
    const grupos = [...new Set(
      transacoes.filter(t => ids.includes(t.id) && t.grupo_parcela).map(t => t.grupo_parcela!),
    )];
    if (grupos.length) {
      const { data: irmas, error: erroIrmas } = await supabase
        .from('transacoes').select('id').in('grupo_parcela', grupos);
      // Sem isso, uma busca que falha vira "não tem parcela" e o aviso nunca aparece.
      if (erroIrmas) throw erroIrmas;
      const todos = new Set([...ids, ...(irmas ?? []).map(r => r.id as string)]);
      if (todos.size > ids.length) {
        const ok = await confirmar(
          `Essa seleção inclui parcelas de outros meses. Serão ${todos.size} lançamentos no total, não ${ids.length}. Confirmar?`,
        );
        if (!ok) return;
        alvoIds = [...todos];
      }
    }

    // O .in() viaja na URL: algumas centenas de UUIDs estouram o limite do request.
    let movidas = 0;
    let erro: unknown = null;
    for (let i = 0; i < alvoIds.length; i += 100) {
      const { data, error } = await supabase
        .from('transacoes').update({ categoria_id: categoriaId })
        .in('id', alvoIds.slice(i, i + 100)).select('id');
      if (error) { erro = error; break; }
      movidas += (data ?? []).length;
    }

    // Reeduca o auto-aprendizado igual à edição de uma transação sozinha, senão a
    // próxima importação devolveria tudo para a categoria antiga.
    const alvo = new Set(alvoIds);
    const regras = new Map<string, { termo_busca: string; categoria_id_sugerida: string; metodo_pagamento_id_sugerido: string }>();
    for (const t of transacoes) {
      if (!alvo.has(t.id) || t.valor >= 0 || !t.metodo_pagamento_id) continue;
      const termo = t.descricao.trim().toLowerCase();
      // A importação casa regra por substring: termo curto demais ("pix") sequestraria
      // todo lançamento que o contenha. Melhor não aprender do que aprender errado.
      if (termo.length < 5) continue;
      regras.set(termo, {
        termo_busca: termo,
        categoria_id_sugerida: categoriaId,
        metodo_pagamento_id_sugerido: t.metodo_pagamento_id,
      });
    }
    if (movidas > 0 && regras.size) {
      await supabase.from('regras_categorizacao')
        .upsert([...regras.values()], { onConflict: 'termo_busca' });
    }

    // Recarrega ANTES de reclamar: o update já foi, a tela não pode ficar defasada.
    await carregar();
    if (erro) throw erro;
    // Zero linhas com PATCH 204 é o sintoma de sessão expirada (RLS barra tudo).
    if (movidas === 0) throw new Error('Nenhuma linha foi movida');
  }

  return (
    <>
      {/* pb-14 no mobile: espaço para o botão flutuante da IA não cobrir o último item */}
      <div className="flex flex-col gap-5 p-5 pb-14 lg:p-8 w-full min-w-0">
        {/* Toolbar: abas + mês + nova transação em uma linha */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="hidden lg:flex gap-1 p-1 bg-zinc-100 dark:bg-[#18181B] border border-zinc-200 dark:border-white/5 rounded-2xl">
            <button
              onClick={() => setAba('resumo')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-sm font-semibold transition-all duration-150 ${
                aba === 'resumo'
                  ? 'text-[#131316] dark:text-[#131316]'
                  : 'text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/5'
              }`}
              style={aba === 'resumo' ? { background: 'rgb(var(--cor-primaria))', boxShadow: '0 0 16px rgb(var(--cor-primaria)/0.3)' } : {}}
            >
              <LayoutGrid size={14} /> Visão Anual
            </button>
            <button
              onClick={() => { setCatFiltro(null); setAba('transacoes'); }}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-sm font-semibold transition-all duration-150 ${
                aba === 'transacoes'
                  ? 'text-[#131316] dark:text-[#131316]'
                  : 'text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/5'
              }`}
              style={aba === 'transacoes' ? { background: 'rgb(var(--cor-primaria))', boxShadow: '0 0 16px rgb(var(--cor-primaria)/0.3)' } : {}}
            >
              <ListChecks size={14} /> Transações
            </button>
            <button
              onClick={() => setAba('projecao')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-sm font-semibold transition-all duration-150 ${
                aba === 'projecao'
                  ? 'text-[#131316] dark:text-[#131316]'
                  : 'text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/5'
              }`}
              style={aba === 'projecao' ? { background: 'rgb(var(--cor-primaria))', boxShadow: '0 0 16px rgb(var(--cor-primaria)/0.3)' } : {}}
            >
              <TrendingUp size={14} /> Projeção
            </button>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <MonthSelector filtro={filtro} onChange={setFiltro} />
            <button
              onClick={() => setSeletorAberto(true)}
              className="btn-primary flex items-center gap-1.5 py-1.5 px-3.5 text-sm"
            >
              <Plus size={14} />
              <span className="hidden sm:inline">Nova Transação</span>
              <span className="sm:hidden">Nova</span>
            </button>
          </div>
        </div>

        {/* ── Desktop: dois painéis lado a lado ────────────────────────────── */}
        {/* Só um dos dois blocos é montado: o escondido por CSS também buscava o ano inteiro. */}
        {telaGrande === true && (
        <div
          className="hidden lg:grid gap-5 items-start min-w-0 transition-[grid-template-columns] duration-300 ease-in-out"
          style={{ gridTemplateColumns: painelAberto ? '250px 1fr' : '44px 1fr' }}
        >

          {/* Painel esquerdo: cards + análise (minimizável) */}
          <div className="flex flex-col gap-3 min-w-0 overflow-hidden">
            <button
              onClick={togglePainel}
              title={painelAberto ? 'Minimizar cards' : 'Expandir cards'}
              className="self-start p-2.5 rounded-xl border border-zinc-200 dark:border-white/10
                         bg-white dark:bg-[#18181B]
                         text-zinc-400 dark:text-[#888]
                         hover:text-zinc-900 dark:hover:text-white
                         hover:border-zinc-300 dark:hover:border-white/20
                         transition-colors"
            >
              {painelAberto ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
            </button>
            <div className={`flex flex-col gap-4 w-[250px] transition-opacity duration-200 ${
              painelAberto ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}>
              <SummaryCards resumo={resumo} resumoAnterior={resumoAnt} loading={loading} compact />
              <SaldoContas />
              <MonthlyInsight
                insight={insight}
                carregando={carregandoAnalise}
                mes={filtro.mes}
                ano={filtro.ano}
              />
            </div>
          </div>

          {/* Painel direito: tabela */}
          <div className="flex flex-col gap-4 min-w-0">
            {aba === 'projecao' ? (
              <ProjecaoTable />
            ) : aba === 'resumo' ? (
              <AnnualTable
                ano={filtro.ano}
                onVerTransacoes={c => { setCatFiltro({ id: c.id, nome: c.nome }); setAba('transacoes'); }}
              />
            ) : (
              <div className="card p-5 animate-fade-in">
                <div className="flex items-center justify-between mb-5">
                  <h2 className="text-base font-display font-semibold text-zinc-900 dark:text-white">Transações do mês</h2>
                  <span className="text-xs text-zinc-500 dark:text-[#B8B8B8] bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/5 px-3 py-1 rounded-full font-semibold">
                    {transacoes.length} registro{transacoes.length !== 1 ? 's' : ''}
                  </span>
                </div>
                <TransactionTable
                  transacoes={transacoes}
                  loading={loading}
                  onDelete={excluirTransacao}
                  onEdit={t => { setTransacaoEditar(t); setModalAberto(true); }}
                  catInicial={catFiltro}
                  categorias={categorias}
                  onMoverCategoria={moverCategoria}
                />
              </div>
            )}
          </div>
        </div>
        )}

        {/* ── Mobile: cards empilhados ──────────────────────────────────────── */}
        {telaGrande === false && (<>
        <div className="lg:hidden flex flex-col gap-4">
          <SummaryCards resumo={resumo} resumoAnterior={resumoAnt} loading={loading} />
          <SaldoContas />
          <MonthlyInsight
            insight={insight}
            carregando={carregandoAnalise}
            mes={filtro.mes}
            ano={filtro.ano}
          />
        </div>

        {/* Mobile: lista de transações recentes */}
        <div className="lg:hidden space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-500 dark:text-[#888] uppercase tracking-wider">Últimas transações</h2>
            {!loading && (
              <span className="text-xs text-zinc-400 dark:text-[#555]">{transacoes.length} no mês</span>
            )}
          </div>
          {loading ? (
            <div className="space-y-2">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="h-[68px] rounded-2xl bg-zinc-100 dark:bg-white/5 animate-pulse" />
              ))}
            </div>
          ) : transacoes.length === 0 ? (
            <div className="text-center py-10 text-zinc-400 dark:text-[#555] text-sm">
              Nenhuma transação neste mês
            </div>
          ) : (
            <div className="space-y-2">
              {transacoes.slice(0, 10).map(t => {
                const isFatPag = isPagamentoFatura(t);
                return (
                  <button
                    key={t.id}
                    onClick={() => { setTransacaoEditar(t); setModalAberto(true); }}
                    className="w-full flex items-center gap-3 p-4 rounded-2xl bg-white dark:bg-[#1F2123] border border-zinc-200/60 dark:border-white/5 text-left active:scale-[0.99] transition-transform"
                  >
                    <div className={`w-2 h-2 rounded-full shrink-0 ${isFatPag ? 'bg-zinc-400 dark:bg-zinc-500' : t.valor > 0 ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-zinc-900 dark:text-white truncate">{t.descricao}</p>
                      <p className="text-xs text-zinc-400 dark:text-[#888] mt-0.5">
                        {t.categorias?.nome ?? 'Sem categoria'} · {t.data_transacao.slice(5).replace('-', '/')}
                      </p>
                    </div>
                    <span className={`text-sm font-semibold tabular-nums shrink-0 ${isFatPag ? 'text-zinc-400 dark:text-zinc-500' : t.valor > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-900 dark:text-white'}`}>
                      {formatarMoeda(t.valor)}
                    </span>
                  </button>
                );
              })}
              {transacoes.length > 10 && (
                <p className="text-center text-xs text-zinc-400 dark:text-[#555] py-2">
                  +{transacoes.length - 10} transações mais neste mês
                </p>
              )}
            </div>
          )}
        </div>
        </>)}
      </div>

      {/* Seletor de tipo de nova transação */}
      {seletorAberto && (
        <Portal>
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setSeletorAberto(false)}>
          <div
            className="bg-white dark:bg-[#1F2123] border border-zinc-200/60 dark:border-white/10 rounded-3xl shadow-2xl w-full max-w-sm p-6 space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-display font-bold text-zinc-900 dark:text-white tracking-tight">Nova Transação</h2>
                <p className="text-xs dark:text-[#888] text-zinc-500 mt-0.5">Como deseja lançar?</p>
              </div>
              <button onClick={() => setSeletorAberto(false)} className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/5 text-zinc-400 dark:text-[#888]">
                <X size={16} />
              </button>
            </div>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => { setSeletorAberto(false); setModalAberto(true); }}
                className="flex items-center gap-3 p-4 rounded-2xl border border-zinc-200 dark:border-white/5 hover:border-primary/40 dark:hover:border-primary/30 hover:bg-primary/5 text-left transition-all group"
              >
                <span className="p-2 rounded-xl bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-primary group-hover:bg-primary/10">
                  <PenLine size={18} />
                </span>
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-white">Manual</p>
                  <p className="text-xs text-zinc-500 dark:text-[#888]">Preencher os dados da transação</p>
                </div>
              </button>
              <button
                onClick={() => { setSeletorAberto(false); router.push('/importar?tab=imagem'); }}
                className="flex items-center gap-3 p-4 rounded-2xl border border-zinc-200 dark:border-white/5 hover:border-primary/40 dark:hover:border-primary/30 hover:bg-primary/5 text-left transition-all group"
              >
                <span className="p-2 rounded-xl bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-primary/70 group-hover:bg-primary/10">
                  <Camera size={18} />
                </span>
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-white">Por Imagem</p>
                  <p className="text-xs text-zinc-500 dark:text-[#888]">IA lê foto de comprovante ou fatura</p>
                </div>
              </button>
              <button
                onClick={() => { setSeletorAberto(false); router.push('/importar?tab=csv'); }}
                className="flex items-center gap-3 p-4 rounded-2xl border border-zinc-200 dark:border-white/5 hover:border-emerald-400/40 dark:hover:border-emerald-500/30 hover:bg-emerald-500/5 text-left transition-all group"
              >
                <span className="p-2 rounded-xl bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-emerald-400 group-hover:bg-emerald-500/10">
                  <FileSpreadsheet size={18} />
                </span>
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-white">Arquivo CSV</p>
                  <p className="text-xs text-zinc-500 dark:text-[#888]">Importar fatura exportada do banco</p>
                </div>
              </button>
            </div>
          </div>
        </div>
        </Portal>
      )}

      <TransactionModal
        open={modalAberto}
        onClose={() => { setModalAberto(false); setTransacaoEditar(undefined); }}
        categorias={categorias}
        metodos={metodos}
        origens={origens}
        filtroMes={filtro}
        onSalvo={carregar}
        transacaoEditar={transacaoEditar}
      />

      {/* Atalho para o chat — a inteligência mora em /chat */}
      <Link
        href="/chat"
        title="Perguntar à IA"
        className="fixed z-40 flex items-center justify-center lg:justify-start gap-2 shadow-lg transition-all duration-200
                   right-4 bottom-[calc(var(--nav-mobile)+12px)]
                   lg:right-6 lg:bottom-6
                   w-11 h-11 rounded-full p-0
                   lg:w-auto lg:h-auto lg:rounded-2xl lg:px-4 lg:py-2.5 text-[#131316]"
        style={{ background: 'rgb(var(--cor-primaria))', boxShadow: '0 6px 18px rgb(var(--cor-primaria)/0.3)' }}
      >
        <MessageSquare size={17} />
        <span className="hidden lg:inline text-sm font-medium">Perguntar à IA</span>
      </Link>
    </>
  );
}
