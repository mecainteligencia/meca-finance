'use client';

import { useState, useEffect, useCallback } from 'react';
import ChatView from '@/components/Chat/ChatView';
import { supabase, buscarTudo } from '@/lib/supabase';
import { mesAtual, mesCompetencia } from '@/lib/dateUtils';
import type { Transacao, Categoria, MetodoPagamento, OrigemReceita, ResumoDashboard, FiltroMes } from '@/types';

function isPagamentoFatura(t: Transacao) {
  return t.descricao.toLowerCase().includes('pagamento de fatura');
}

function buildRange(f: FiltroMes) {
  const inicio = `${f.ano}-${String(f.mes).padStart(2, '0')}-01`;
  const fim = `${f.ano}-${String(f.mes).padStart(2, '0')}-${new Date(f.ano, f.mes, 0).getDate()}`;
  return { inicio, fim };
}

// data = mês da fatura (o que se paga); mesGasto = mês da compra, com a parcela no seu mês, como na tela Orçamento.
export interface HistoricoItem { descricao: string; valor: number; data: string; mesGasto: string; categoria: string | null; metodo: string | null }

// Janela padrão: 6 meses. Períodos mais antigos são buscados sob demanda,
// quando a IA responde {"tipo":"buscar_historico"}.
const MESES_JANELA = 6;

// Primeiro dia do mês N-1 meses antes do mês do filtro.
function inicioJanela(f: FiltroMes, meses = MESES_JANELA): string {
  const totalMeses = (f.mes - 1) - (meses - 1);
  const ano = f.ano + Math.floor(totalMeses / 12);
  const mes = ((totalMeses % 12) + 12) % 12 + 1;
  return `${ano}-${String(mes).padStart(2, '0')}-01`;
}

const primeiro = <T,>(v: T | T[] | null) => (Array.isArray(v) ? v[0] : v);

async function fetchHistorico(f: FiltroMes, desde?: string): Promise<HistoricoItem[]> {
  // Paginado: cortado em 1000 linhas, a IA somaria os meses com lançamentos faltando.
  const { data } = await buscarTudo((de, ate) => supabase
    .from('transacoes')
    .select('descricao, valor, data_transacao, data_fatura, parcela_num, categorias(nome), metodos_pagamento(nome)')
    .gte('data_fatura', desde ?? inicioJanela(f))
    .order('data_fatura', { ascending: false })
    .order('id')
    .range(de, ate));

  const rows = (data ?? []) as unknown as { descricao: string; valor: number; data_transacao: string; data_fatura: string | null; parcela_num: number | null; categorias: { nome: string } | { nome: string }[] | null; metodos_pagamento: { nome: string } | { nome: string }[] | null }[];
  return rows.map(t => ({
    descricao: t.descricao,
    valor: t.valor,
    data: t.data_fatura ?? t.data_transacao,
    mesGasto: mesCompetencia(t.data_transacao, t.parcela_num),
    categoria: primeiro(t.categorias)?.nome ?? null,
    metodo: primeiro(t.metodos_pagamento)?.nome ?? null,
  }));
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
    if (t.valor > 0) { if (!isPagamentoFatura(t)) saldoAVista += t.valor; continue; }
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

export default function ChatPage() {
  const [filtro] = useState<FiltroMes>(mesAtual);
  const [transacoes, setTransacoes] = useState<Transacao[]>([]);
  const [resumo, setResumo] = useState<ResumoDashboard>({ saldoAVista: 0, totalFixos: 0, totalVariaveis: 0, totalFaturasCartao: 0 });
  const [historico, setHistorico] = useState<HistoricoItem[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [metodos, setMetodos] = useState<MetodoPagamento[]>([]);
  const [origens, setOrigens] = useState<OrigemReceita[]>([]);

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
    const [{ transacoes, resumo }, hist] = await Promise.all([fetchResumo(filtro), fetchHistorico(filtro)]);
    setTransacoes(transacoes);
    setResumo(resumo);
    setHistorico(hist);
  }, [filtro]);

  useEffect(() => { carregar(); }, [carregar]);

  return (
    <div className="flex flex-col gap-3 px-4 pt-4 pb-2 lg:px-8 lg:pt-6 w-full min-w-0">
      <ChatView
        resumo={resumo}
        transacoes={transacoes}
        historico={historico}
        historicoDesde={inicioJanela(filtro)}
        onAmpliarHistorico={desde => fetchHistorico(filtro, desde)}
        categorias={categorias}
        metodos={metodos}
        origens={origens}
        filtro={filtro}
        onSalvo={carregar}
      />
    </div>
  );
}
