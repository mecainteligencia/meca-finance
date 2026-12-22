'use client';

import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { Pencil, Trash2, ChevronLeft, ChevronRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { apagarTransacoes } from '@/lib/pagamentos';
import { formatarMoeda, calcularDataFatura } from '@/lib/dateUtils';
import TransactionModal from '@/components/TransactionForm/TransactionModal';
import type { MetodoPagamento, Transacao, GastoPorCategoria, Categoria, OrigemReceita } from '@/types';
import { confirmar, falhou } from '@/components/ui/confirmar';
import { TIPOS, tipoCompra, vazio, BarraTipos, type TipoCompra } from './tiposCompra';

const DonutChart = dynamic(() => import('./DonutChart'), {
  ssr: false,
  loading: () => <div className="h-48 bg-zinc-100 dark:bg-white/5 rounded-xl animate-pulse" />,
});

interface Props {
  cartao: MetodoPagamento;
}

export default function InvoiceView({ cartao }: Props) {
  const [transacoes, setTransacoes] = useState<Transacao[]>([]);
  const [gastosPorCategoria, setGastosPorCategoria] = useState<GastoPorCategoria[]>([]);
  const [loading, setLoading] = useState(true);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [metodos, setMetodos] = useState<MetodoPagamento[]>([]);
  const [origens, setOrigens] = useState<OrigemReceita[]>([]);
  const [editando, setEditando] = useState<Transacao | null>(null);
  // Deslocamento em meses a partir da fatura atual. O dia_fechamento é só um palpite:
  // em cartão que fecha em dia diferente a cada mês, a "fatura atual" pode cair no mês
  // vizinho na virada. Navegar resolve isso e dá o histórico de faturas junto.
  const [offset, setOffset] = useState(0);
  const [filtroTipo, setFiltroTipo] = useState<TipoCompra | null>(null);

  const base = calcularDataFatura(new Date(), cartao.dia_fechamento ?? 1);
  const dataFaturaAtual = new Date(base.getFullYear(), base.getMonth() + offset, 1);
  const anoFatura = dataFaturaAtual.getFullYear();
  const mesFatura = dataFaturaAtual.getMonth() + 1;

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

  useEffect(() => { setFiltroTipo(null); carregar(); }, [cartao.id, offset]);

  async function carregar() {
    setLoading(true);
    const inicioFatura = `${anoFatura}-${String(mesFatura).padStart(2, '0')}-01`;
    const fimFatura = `${anoFatura}-${String(mesFatura).padStart(2, '0')}-${new Date(anoFatura, mesFatura, 0).getDate()}`;

    const { data } = await supabase
      .from('transacoes')
      .select('*, categorias(*), metodos_pagamento(*)')
      .eq('metodo_pagamento_id', cartao.id)
      .gte('data_fatura', inicioFatura)
      .lte('data_fatura', fimFatura)
      .order('data_transacao', { ascending: false });

    const lista = (data ?? []) as Transacao[];
    setTransacoes(lista);

    const grupos: Record<string, { categoria: Categoria; total: number }> = {};
    let totalGeral = 0;
    for (const t of lista) {
      if (t.valor >= 0 || !t.categorias) continue;
      const abs = Math.abs(t.valor);
      totalGeral += abs;
      const id = t.categoria_id;
      if (!grupos[id]) grupos[id] = { categoria: t.categorias, total: 0 };
      grupos[id].total += abs;
    }
    const cats: GastoPorCategoria[] = Object.values(grupos).map(g => ({
      ...g,
      percentual: totalGeral > 0 ? (g.total / totalGeral) * 100 : 0,
    }));
    setGastosPorCategoria(cats.sort((a, b) => b.total - a.total));
    setLoading(false);
  }

  async function excluir(t: Transacao) {
    if (t.grupo_parcela) {
      if (!await confirmar(`"${t.descricao}" é parcelada (${t.parcela_num}/${t.parcela_total}). Excluir TODAS as parcelas?`)) return;
      await falhou(await apagarTransacoes('grupo_parcela', [t.grupo_parcela]), 'excluir');
    } else {
      if (!await confirmar(`Excluir "${t.descricao}"?`)) return;
      await falhou(await apagarTransacoes('id', [t.id]), 'excluir');
    }
    carregar();
  }

  const totalFatura = transacoes.reduce((s, t) => s + (t.valor < 0 ? Math.abs(t.valor) : 0), 0);
  // Mesma base do total (só débitos), para os três somarem exatamente a fatura.
  const porTipo = vazio();
  for (const t of transacoes) if (t.valor < 0) porTipo[tipoCompra(t)] += Math.abs(t.valor);
  const listaVisivel = filtroTipo ? transacoes.filter(t => t.valor < 0 && tipoCompra(t) === filtroTipo) : transacoes;
  const nomesMeses = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const mesFaturaLabel = `${nomesMeses[dataFaturaAtual.getMonth()]}/${anoFatura}`;
  const filtroMes = { mes: mesFatura, ano: anoFatura };

  return (
    <div className="space-y-6">
      {/* Header da fatura */}
      <div className="card p-5">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setOffset(o => o - 1)}
                className="p-1 rounded-md text-zinc-400 hover:text-primary hover:bg-primary/10 transition-colors"
                title="Fatura anterior"
              >
                <ChevronLeft size={14} />
              </button>
              <p className="text-xs text-zinc-500 uppercase tracking-wider">Fatura {mesFaturaLabel}</p>
              <button
                onClick={() => setOffset(o => o + 1)}
                className="p-1 rounded-md text-zinc-400 hover:text-primary hover:bg-primary/10 transition-colors"
                title="Próxima fatura"
              >
                <ChevronRight size={14} />
              </button>
              {offset !== 0 && (
                <button
                  onClick={() => setOffset(0)}
                  className="text-[10px] text-zinc-400 hover:text-primary underline underline-offset-2 ml-1"
                >
                  atual
                </button>
              )}
            </div>
            <p className="text-3xl font-bold text-zinc-900 dark:text-white mt-1">
              {loading ? '—' : formatarMoeda(totalFatura)}
            </p>
          </div>
          <div className="text-right text-xs text-zinc-500 space-y-1">
            {cartao.dia_fechamento && <p>Fecha ~dia {cartao.dia_fechamento}</p>}
            {cartao.dia_vencimento && <p>Vence dia {cartao.dia_vencimento}</p>}
          </div>
        </div>
        {!loading && transacoes.length === 0 && (
          <p className="text-sm text-zinc-400 mt-4">Nenhuma compra nesta fatura ainda.</p>
        )}
        {!loading && totalFatura > 0 && (
          <div className="mt-4">
            <BarraTipos valores={porTipo} />
            <div className="grid grid-cols-3 gap-1 mt-2 -mx-2">
              {TIPOS.map(({ id, label, cor }) => (
                <button
                  key={id}
                  onClick={() => setFiltroTipo(f => f === id ? null : id)}
                  disabled={porTipo[id] === 0}
                  aria-pressed={filtroTipo === id}
                  className={`text-left px-2 py-2 rounded-xl transition-colors disabled:opacity-40 ${
                    filtroTipo === id ? 'bg-primary/10' : 'enabled:hover:bg-zinc-100 dark:enabled:hover:bg-white/5'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-[#888] leading-tight">
                    <span className="w-2 h-2 rounded-sm shrink-0" style={{ background: cor }} />
                    {label}
                  </span>
                  <span className="block text-sm font-semibold tabular-nums text-zinc-900 dark:text-white mt-0.5">
                    {formatarMoeda(porTipo[id])}
                  </span>
                </button>
              ))}
            </div>
            {offset > 0 && (
              <p className="text-[11px] text-zinc-400 mt-1">Fatura futura: as compras à vista ainda vão entrar.</p>
            )}
          </div>
        )}
      </div>

      {/* Enquanto carrega o mês novo, esconde o corpo: transacoes/gastosPorCategoria
          ainda são do mês anterior e apareceriam sob o rótulo do mês novo. */}
      {loading && (
        <div className="h-40 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
        </div>
      )}

      {/* Gráfico por categoria */}
      {!loading && gastosPorCategoria.length > 0 && (
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 mb-4">Distribuição por Categoria</h3>
          <DonutChart dados={gastosPorCategoria} />
        </div>
      )}

      {/* Transações da fatura */}
      {!loading && transacoes.length > 0 && (
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200">
            <h3 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
              Transações da Fatura
              {filtroTipo && (
                <button onClick={() => setFiltroTipo(null)} className="ml-2 text-[11px] font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                  {TIPOS.find(x => x.id === filtroTipo)!.label} ✕
                </button>
              )}
            </h3>
          </div>
          <div className="divide-y divide-zinc-200/60 dark:divide-zinc-700/40">
            {listaVisivel.map(t => (
              <div key={t.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-5 py-3 hover:bg-zinc-100/60 dark:hover:bg-zinc-800/60 transition-colors group">
                {/* Descrição */}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 break-words">
                      {t.descricao}
                    </span>
                    {t.parcela_num && t.parcela_total && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 tabular-nums shrink-0">
                        {t.parcela_num}/{t.parcela_total}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {t.data_transacao.split('-').reverse().join('/')} · {t.criado_por}
                  </p>
                </div>

                {/* Valor */}
                <span className={`text-sm font-semibold tabular-nums whitespace-nowrap ${t.valor >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-900 dark:text-zinc-100'}`}>
                  {t.valor >= 0 ? '+' : ''}{formatarMoeda(t.valor)}
                </span>

                {/* Ações */}
                <div className="flex gap-1 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => setEditando(t)}
                    className="p-1.5 rounded-lg hover:bg-primary/10 text-zinc-400 dark:text-zinc-500 hover:text-primary transition-colors"
                    title="Editar"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    onClick={() => excluir(t)}
                    className="p-1.5 rounded-lg hover:bg-rose-500/15 text-zinc-400 dark:text-zinc-500 hover:text-rose-500 transition-colors"
                    title="Excluir"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal de edição */}
      <TransactionModal
        open={!!editando}
        onClose={() => setEditando(null)}
        categorias={categorias}
        metodos={metodos}
        origens={origens}
        filtroMes={filtroMes}
        onSalvo={() => { setEditando(null); carregar(); }}
        transacaoEditar={editando ?? undefined}
      />
    </div>
  );
}
