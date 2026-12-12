'use client';

import { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, Pencil, TrendingUp, Repeat, CheckCircle2, CalendarClock, Loader2, Link2, HelpCircle, ChevronDown, ChevronUp, ArrowRight } from 'lucide-react';
import MonthSelector from '@/components/Dashboard/MonthSelector';
import TransactionModal from '@/components/TransactionForm/TransactionModal';
import RecorrenteModal from '@/components/Receitas/RecorrenteModal';
import VincularLancamentosModal, { janelaVinculo, type Lancamento } from '@/components/Pagamentos/VincularLancamentosModal';
import { supabase } from '@/lib/supabase';
import { mesAtual, formatarMoeda } from '@/lib/dateUtils';
import { MESES_SEM_PRAZO, type Transacao, type Categoria, type MetodoPagamento, type FiltroMes, type OrigemReceita, type ReceitaRecorrente } from '@/types';
import { confirmar, falhou } from '@/components/ui/confirmar';

function isPagamentoFatura(t: Transacao) {
  return t.descricao.toLowerCase().includes('pagamento de fatura');
}

function buildRange(f: FiltroMes) {
  const inicio = `${f.ano}-${String(f.mes).padStart(2, '0')}-01`;
  const fim = `${f.ano}-${String(f.mes).padStart(2, '0')}-${new Date(f.ano, f.mes, 0).getDate()}`;
  return { inicio, fim };
}

function formatarData(iso: string) {
  return iso.split('-').reverse().join('/');
}

/** Entrada já presa a uma recorrente — pode ter caído fora do mês exibido. */
interface Vinculada {
  id: string;
  valor: number;
  data_transacao: string;
  receita_recorrente_id: string;
}

/**
 * Entradas vinculadas de um período folgado (mês anterior ao seguinte). A janela real
 * de cada recorrente depende do dia previsto dela, então o recorte fino é feito depois.
 */
async function fetchVinculadas(f: FiltroMes): Promise<Vinculada[]> {
  const de = new Date(f.ano, f.mes - 2, 1);
  const ate = new Date(f.ano, f.mes + 1, 0);
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const { data } = await supabase
    .from('transacoes')
    .select('id, valor, data_transacao, receita_recorrente_id')
    .not('receita_recorrente_id', 'is', null)
    .gte('data_transacao', iso(de))
    .lte('data_transacao', iso(ate));

  return (data ?? []) as Vinculada[];
}

async function fetchReceitas(f: FiltroMes): Promise<Transacao[]> {
  const { inicio, fim } = buildRange(f);
  const { data } = await supabase
    .from('transacoes')
    .select('*, origens_receita(*)')
    .gt('valor', 0)
    .gte('data_transacao', inicio)
    .lte('data_transacao', fim)
    .order('data_transacao', { ascending: false });

  return ((data ?? []) as Transacao[]).filter(t => !isPagamentoFatura(t));
}

export default function ReceitasPage() {
  const [filtro, setFiltro] = useState<FiltroMes>(mesAtual);
  const [receitas, setReceitas] = useState<Transacao[]>([]);
  const [origens, setOrigens] = useState<OrigemReceita[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [metodos, setMetodos] = useState<MetodoPagamento[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalAberto, setModalAberto] = useState(false);
  const [transacaoEditar, setTransacaoEditar] = useState<Transacao | undefined>(undefined);

  // Receitas recorrentes
  const [recorrentes, setRecorrentes] = useState<ReceitaRecorrente[]>([]);
  const [vinculadas, setVinculadas] = useState<Vinculada[]>([]);
  const [modalRecAberto, setModalRecAberto] = useState(false);
  const [recorrenteEditar, setRecorrenteEditar] = useState<ReceitaRecorrente | undefined>(undefined);
  const [sugestaoRec, setSugestaoRec] = useState<Partial<ReceitaRecorrente> | undefined>(undefined);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [vinculando, setVinculando] = useState<ReceitaRecorrente | null>(null);
  const [ajudaAberta, setAjudaAberta] = useState(false);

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
    const [lista, vincs, { data: recs }] = await Promise.all([
      fetchReceitas(filtro),
      fetchVinculadas(filtro),
      supabase
        .from('receitas_recorrentes')
        .select('*, metodos_pagamento(*), origens_receita(*)')
        .eq('ativo', true)
        .order('dia_previsto'),
    ]);
    setReceitas(lista);
    setVinculadas(vincs);
    setRecorrentes((recs ?? []) as ReceitaRecorrente[]);
    setLoading(false);
  }, [filtro]);

  useEffect(() => { carregar(); }, [carregar]);

  const total = receitas.reduce((soma, t) => soma + t.valor, 0);

  // Recorrentes que valem no mês selecionado (inicio <= mês < inicio + meses)
  const previstasNoMes = recorrentes.filter(r => {
    const [ano, mes] = r.inicio.split('-').map(Number);
    const diff = (filtro.ano - ano) * 12 + (filtro.mes - mes);
    return diff >= 0 && diff < r.meses;
  });
  // Quanto cada recorrente já recebeu no mês: soma das entradas vinculadas que caem
  // dentro da janela dela. Fica fora do total do mês de propósito — o recebimento pode
  // ter caído em outro mês, e "Entradas" continua sendo o caixa do mês exibido.
  const recebidoPor = new Map<string, number>();
  for (const r of previstasNoMes) {
    const { inicio, fim } = janelaVinculo('receita', filtro.ano, filtro.mes, r.dia_previsto);
    const soma = vinculadas
      .filter(v => v.receita_recorrente_id === r.id && v.data_transacao >= inicio && v.data_transacao <= fim)
      .reduce((s, v) => s + v.valor, 0);
    if (soma > 0) recebidoPor.set(r.id, soma);
  }

  // Entrada já lançada (import do extrato, por ex.) que corresponde a uma recorrente ainda
  // não vinculada: mesma conta e mesmo valor, no mês. Sem isso, confirmar criaria uma
  // SEGUNDA entrada do mesmo dinheiro — e a descrição do extrato ("Pix recebido de Fulano")
  // é diferente da recorrente, então o painel de duplicatas também não pegaria.
  // splice: cada entrada só pode ser candidata de uma recorrente.
  const candidatos = new Map<string, Transacao>();
  {
    const livres = receitas.filter(t => !t.receita_recorrente_id);
    for (const r of previstasNoMes) {
      if (recebidoPor.has(r.id)) continue;
      const i = livres.findIndex(t =>
        t.metodo_pagamento_id === r.metodo_pagamento_id &&
        Math.round(t.valor * 100) === Math.round(r.valor * 100)
      );
      if (i >= 0) candidatos.set(r.id, livres.splice(i, 1)[0]);
    }
  }

  // Falta receber: recorrentes do mês que ainda não têm entrada vinculada nem candidata.
  const totalPrevisto = previstasNoMes
    .filter(r => !recebidoPor.has(r.id) && !candidatos.has(r.id))
    .reduce((s, r) => s + r.valor, 0);
  // O previsto do mês é o quadro completo: o que já caiu mais o que ainda deve cair.
  const totalGeralPrevisto = total + totalPrevisto;

  const hoje = new Date();
  const mesFuturo = filtro.ano > hoje.getFullYear() ||
    (filtro.ano === hoje.getFullYear() && filtro.mes > hoje.getMonth() + 1);

  async function confirmarRecebimento(r: ReceitaRecorrente) {
    setConfirmando(r.id);
    const ultimoDia = new Date(filtro.ano, filtro.mes, 0).getDate();
    const dia = Math.min(r.dia_previsto, ultimoDia);
    const data = `${filtro.ano}-${String(filtro.mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    await falhou(await supabase.from('transacoes').insert({
      descricao: r.descricao,
      valor: r.valor,
      data_transacao: data,
      data_fatura: data,
      categoria_id: null,
      metodo_pagamento_id: r.metodo_pagamento_id,
      criado_por: r.criado_por,
      origem_receita_id: r.origem_receita_id ?? null,
      receita_recorrente_id: r.id,
    }));
    setConfirmando(null);
    carregar();
  }

  // Marca entradas que JÁ existem como sendo o recebimento desta recorrente, em vez de
  // inserir outras. É o mesmo dinheiro, não um novo. Lista vazia desfaz o vínculo.
  async function definirRecebimento(r: ReceitaRecorrente, lancamentos: Lancamento[]) {
    setVinculando(null);
    setConfirmando(r.id);
    const { inicio, fim } = janelaVinculo('receita', filtro.ano, filtro.mes, r.dia_previsto);

    // Solta o que estava preso nesta janela e prende só o que foi escolhido agora —
    // sem o recorte por data, desmarcaria também os recebimentos dos outros meses.
    const soltou = await supabase
      .from('transacoes')
      .update({ receita_recorrente_id: null })
      .eq('receita_recorrente_id', r.id)
      .gte('data_transacao', inicio)
      .lte('data_transacao', fim);

    const presos = await Promise.all(lancamentos.map(l =>
      supabase
        .from('transacoes')
        .update({
          receita_recorrente_id: r.id,
          origem_receita_id: l.origem_receita_id ?? r.origem_receita_id ?? null,
        })
        .eq('id', l.id)
    ));
    await falhou({ error: soltou.error ?? presos.find(x => x.error)?.error });

    setConfirmando(null);
    carregar();
  }

  async function excluirRecorrente(r: ReceitaRecorrente) {
    // A recorrente vale em cada mês pela janela `inicio <= mês < inicio + meses`, então
    // apagar a linha a tira também dos meses já passados (aqui, na Projeção e na tabela
    // anual). Se ela já rodou algum mês, encurta a janela em vez de excluir.
    const [ano, mes] = r.inicio.split('-').map(Number);
    const hoje = new Date();
    const mesesRodados = (hoje.getFullYear() - ano) * 12 + (hoje.getMonth() + 1 - mes);

    // Só começa no futuro: não há histórico pra preservar, apaga de fato.
    if (mesesRodados < 0) {
      if (!await confirmar(`Excluir a receita recorrente "${r.descricao}"? Ela ainda não começou.`)) return;
      await falhou(await supabase.from('receitas_recorrentes').delete().eq('id', r.id), 'excluir');
      carregar();
      return;
    }

    const nomeMes = (d: Date) => d.toLocaleDateString('pt-BR', { month: 'long' });
    const resposta = await confirmar(
      `Encerrar a receita recorrente "${r.descricao}"? A partir do mês escolhido ela deixa de ser prevista.`
      + ' Os meses anteriores e as entradas já lançadas continuam como estão.',
      {
        rotulo: `Parar em ${nomeMes(hoje)}`,
        rotuloAlternativo: `Parar em ${nomeMes(new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1))}`,
      }
    );
    if (!resposta) return;

    // Parar no próximo mês = o mês atual ainda conta na janela.
    const meses = mesesRodados + (resposta === 'alt' ? 1 : 0);
    await falhou(meses < 1
      ? await supabase.from('receitas_recorrentes').delete().eq('id', r.id)
      : await supabase.from('receitas_recorrentes').update({ meses }).eq('id', r.id));
    carregar();
  }

  // Transforma uma entrada já lançada em receita recorrente, herdando os dados dela.
  function tornarRecorrente(t: Transacao) {
    setRecorrenteEditar(undefined);
    setSugestaoRec({
      descricao: t.descricao,
      valor: t.valor,
      dia_previsto: Number(t.data_transacao.slice(8, 10)),
      metodo_pagamento_id: t.metodo_pagamento_id,
      origem_receita_id: t.origem_receita_id,
      criado_por: t.criado_por,
    });
    setModalRecAberto(true);
  }

  function abrirNova() {
    setTransacaoEditar(undefined);
    setModalAberto(true);
  }

  function abrirEdicao(t: Transacao) {
    setTransacaoEditar(t);
    setModalAberto(true);
  }

  async function excluir(id: string) {
    if (!await confirmar('Excluir esta receita?')) return;
    await falhou(await supabase.from('transacoes').delete().eq('id', id), 'excluir');
    carregar();
  }

  return (
    <>
      <div className="flex flex-col gap-5 p-5 lg:p-8 w-full min-w-0">
        {/* Toolbar */}
        <div className="flex items-center justify-end gap-2 flex-wrap">
          <MonthSelector filtro={filtro} onChange={setFiltro} />
          <button onClick={abrirNova} className="btn-primary flex items-center gap-1.5 py-1.5 px-3.5 text-sm">
            <Plus size={14} />
            <span className="hidden sm:inline">Nova Receita</span>
            <span className="sm:hidden">Nova</span>
          </button>
        </div>

        {/* Total: previsto do mês, e o quanto dele já entrou */}
        <div className="card p-5 flex items-center gap-4">
          <span className="p-3 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
            <TrendingUp size={22} />
          </span>
          <div className="flex flex-wrap items-end gap-x-10 gap-y-3 min-w-0">
            <div>
              <p className="text-xs text-zinc-500 dark:text-[#888]">Total previsto</p>
              <p className="text-2xl font-display font-bold text-zinc-900 dark:text-white tabular-nums">
                {formatarMoeda(totalGeralPrevisto)}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500 dark:text-[#888]">Total recebido</p>
              <p className="text-xl font-display font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatarMoeda(total)}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500 dark:text-[#888]">Falta receber</p>
              <p className={`text-xl font-display font-semibold tabular-nums ${
                totalPrevisto > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-zinc-400 dark:text-[#555]'
              }`}>
                {formatarMoeda(totalPrevisto)}
              </p>
            </div>
          </div>
        </div>

        {/* Receitas recorrentes */}
        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Repeat size={15} className="text-zinc-400 dark:text-[#888]" />
              <h2 className="text-base font-display font-semibold text-zinc-900 dark:text-white">Recorrentes</h2>
            </div>
            <button
              onClick={() => { setRecorrenteEditar(undefined); setSugestaoRec(undefined); setModalRecAberto(true); }}
              className="btn-ghost flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-300 dark:border-white/10 text-xs font-semibold text-zinc-600 dark:text-[#B8B8B8] hover:text-zinc-900 dark:hover:text-white"
            >
              <Plus size={13} /> Recorrente
            </button>
          </div>

          {/* "Recorrente" sugere repetição sem fim, e o campo meses aceita 1 —
              é assim que se registra uma entrada única que ainda vai cair. */}
          <button
            onClick={() => setAjudaAberta(v => !v)}
            className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold
                       text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white transition-colors"
          >
            <HelpCircle size={13} />
            Vou receber algo só uma vez. Como registro?
            {ajudaAberta ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>

          <div className="grid transition-[grid-template-rows] duration-300 ease-in-out"
            style={{ gridTemplateRows: ajudaAberta ? '1fr' : '0fr' }}>
            <div className="overflow-hidden">
              <div className="mb-4 rounded-xl border border-zinc-200/60 dark:border-white/5
                              bg-zinc-50 dark:bg-white/[0.02] p-4 text-xs space-y-2">
                <p className="text-zinc-500 dark:text-[#B8B8B8] leading-relaxed">
                  Cadastre como recorrente com <strong>meses = 1</strong>. Ela vale só no mês de
                  início e aparece na <strong>Projeção</strong> apenas nele.
                </p>
                <p className="flex items-start gap-1.5 text-[#5a7d2a] dark:text-primary">
                  <ArrowRight size={12} className="mt-0.5 shrink-0" />
                  <span>Serve para projeto fechado, 13º, bônus — qualquer entrada que você já sabe que vem.</span>
                </p>
                <p className="text-zinc-400 dark:text-[#666] leading-relaxed">
                  Entradas que já caíram não precisam disso: elas entram sozinhas na média que a
                  Projeção usa nos meses sem recorrente cadastrada.
                </p>
              </div>
            </div>
          </div>

          {previstasNoMes.length === 0 ? (
            <p className="text-sm text-zinc-400 dark:text-[#555] text-center py-4">
              Nenhuma receita recorrente prevista neste mês
            </p>
          ) : (
            <div className="space-y-2">
              {previstasNoMes.map(r => {
                const recebido = recebidoPor.get(r.id);
                const recebida = recebido != null;
                const diferenca = (recebido ?? 0) - r.valor;
                const candidata = candidatos.get(r.id);
                return (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-2xl bg-white dark:bg-[#1F2123] border border-zinc-200/60 dark:border-white/5"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-2 h-2 rounded-full shrink-0 ${recebida ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                      <p className="flex-1 min-w-0 text-sm font-medium text-zinc-900 dark:text-white truncate">{r.descricao}</p>
                      <span className={`text-sm font-semibold tabular-nums shrink-0 ${
                        recebida ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                      }`}>
                        {formatarMoeda(r.valor)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-1 pl-[18px] flex-wrap">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-zinc-400 dark:text-[#888] truncate">
                          {r.metodos_pagamento?.nome ?? 'Banco'} · dia {r.dia_previsto} · {r.criado_por}
                          {r.origens_receita?.nome ? ` · ${r.origens_receita.nome}` : ''}
                          {r.meses >= MESES_SEM_PRAZO ? ' · sem prazo' : ''}
                        </p>
                        {candidata && (
                          <p className="text-xs text-sky-600 dark:text-sky-400 truncate mt-0.5">
                            Já lançado: {candidata.descricao} · {formatarData(candidata.data_transacao)}
                          </p>
                        )}
                        {recebido != null && Math.abs(diferenca) >= 0.01 && (
                          <p className="text-xs text-amber-600 dark:text-amber-400 truncate mt-0.5 tabular-nums">
                            Recebido {formatarMoeda(recebido)} · {formatarMoeda(Math.abs(diferenca))}{' '}
                            {diferenca < 0 ? 'a menos' : 'a mais'} que o previsto
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0 ml-auto">
                        {recebida ? (
                          <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 px-2 py-1 rounded-full bg-emerald-500/10">
                            <CheckCircle2 size={12} /> Recebida
                          </span>
                        ) : candidata ? (
                          <button
                            onClick={() => setVinculando(r)}
                            disabled={confirmando === r.id}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold bg-sky-500/10 text-sky-700 dark:text-sky-400 hover:bg-sky-500/20 transition-colors"
                            title="Este dinheiro já está lançado — vincular em vez de criar outra entrada"
                          >
                            {confirmando === r.id
                              ? <Loader2 size={12} className="animate-spin" />
                              : <Link2 size={12} />}
                            Vincular
                          </button>
                        ) : mesFuturo ? (
                          <span className="flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400 px-2 py-1 rounded-full bg-amber-500/10">
                            <CalendarClock size={12} /> Prevista
                          </span>
                        ) : (
                          <button
                            onClick={() => confirmarRecebimento(r)}
                            disabled={confirmando === r.id}
                            className="btn-primary flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs"
                          >
                            {confirmando === r.id
                              ? <Loader2 size={12} className="animate-spin" />
                              : <CheckCircle2 size={12} />}
                            Confirmar
                          </button>
                        )}
                        {(recebida || !candidata) && (
                          <button
                            onClick={() => setVinculando(r)}
                            className="btn-ghost p-1.5 rounded-lg text-zinc-400 hover:text-sky-500"
                            title="Escolher à mão quais entradas são este recebimento"
                          >
                            <Link2 size={14} />
                          </button>
                        )}
                        <button
                          onClick={() => { setRecorrenteEditar(r); setModalRecAberto(true); }}
                          className="btn-ghost p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-white"
                          title="Editar recorrente"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => excluirRecorrente(r)}
                          className="btn-ghost p-1.5 rounded-lg text-zinc-400 hover:text-rose-500"
                          title="Excluir recorrente"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Lista */}
        <div className="card p-5">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-base font-display font-semibold text-zinc-900 dark:text-white">Entradas</h2>
            <span className="text-xs text-zinc-500 dark:text-[#B8B8B8] bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/5 px-3 py-1 rounded-full font-semibold">
              {receitas.length} registro{receitas.length !== 1 ? 's' : ''}
            </span>
          </div>

          {loading ? (
            <div className="space-y-2">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="h-[64px] rounded-2xl bg-zinc-100 dark:bg-white/5 animate-pulse" />
              ))}
            </div>
          ) : receitas.length === 0 ? (
            <div className="text-center py-12 text-zinc-400 dark:text-[#555] text-sm">
              Nenhuma receita neste mês
            </div>
          ) : (
            <div className="space-y-2">
              {receitas.map(t => (
                <div
                  key={t.id}
                  className="p-3.5 rounded-2xl bg-white dark:bg-[#1F2123] border border-zinc-200/60 dark:border-white/5"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                    <p className="flex-1 min-w-0 text-sm font-medium text-zinc-900 dark:text-white truncate">{t.descricao}</p>
                    <span className="text-sm font-semibold tabular-nums shrink-0 text-emerald-600 dark:text-emerald-400">
                      {formatarMoeda(t.valor)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-0.5 pl-[18px]">
                    <div className="flex items-center gap-1.5 text-xs text-zinc-400 dark:text-[#888] min-w-0">
                      {t.origem_receita_id ? (
                        <span className="truncate">{t.origens_receita?.nome ?? 'Origem'}</span>
                      ) : (
                        <button
                          onClick={() => abrirEdicao(t)}
                          className="text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap"
                        >
                          Sem origem — informar
                        </button>
                      )}
                      <span>·</span>
                      <span className="whitespace-nowrap">{formatarData(t.data_transacao)}</span>
                    </div>
                    <div className="flex items-center shrink-0">
                      <button
                        onClick={() => tornarRecorrente(t)}
                        className="btn-ghost p-1.5 rounded-lg text-zinc-400 hover:text-emerald-500"
                        title="Marcar como receita recorrente"
                      >
                        <Repeat size={14} />
                      </button>
                      <button
                        onClick={() => abrirEdicao(t)}
                        className="btn-ghost p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-white"
                        title="Editar"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => excluir(t.id)}
                        className="btn-ghost p-1.5 rounded-lg text-zinc-400 hover:text-rose-500"
                        title="Excluir"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <TransactionModal
        open={modalAberto}
        onClose={() => { setModalAberto(false); setTransacaoEditar(undefined); }}
        categorias={categorias}
        metodos={metodos}
        origens={origens}
        filtroMes={filtro}
        onSalvo={carregar}
        transacaoEditar={transacaoEditar}
        tipoInicial="receita"
      />

      {vinculando && (
        <VincularLancamentosModal
          tipo="receita"
          titulo={vinculando.descricao}
          afimId={vinculando.metodo_pagamento_id}
          valorPrevisto={vinculando.valor}
          ano={filtro.ano}
          mes={filtro.mes}
          diaPrevisto={vinculando.dia_previsto}
          vinculoId={vinculando.id}
          preSelecionados={candidatos.get(vinculando.id) ? [candidatos.get(vinculando.id)!.id] : []}
          onConfirmar={l => definirRecebimento(vinculando, l)}
          onCancelar={() => setVinculando(null)}
        />
      )}

      {modalRecAberto && (
        <RecorrenteModal
          key={recorrenteEditar?.id ?? sugestaoRec?.descricao ?? 'nova'}
          open
          onClose={() => { setModalRecAberto(false); setRecorrenteEditar(undefined); setSugestaoRec(undefined); }}
          metodos={metodos}
          origens={origens}
          filtroMes={filtro}
          onSalvo={carregar}
          recorrenteEditar={recorrenteEditar}
          sugestao={sugestaoRec}
        />
      )}
    </>
  );
}
