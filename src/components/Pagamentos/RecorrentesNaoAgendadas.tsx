'use client';

import { useState, useEffect } from 'react';
import { Sparkles, Plus, X, Loader2 } from 'lucide-react';
import { supabase, buscarTudo } from '@/lib/supabase';
import { falhou } from '@/components/ui/confirmar';
import { formatarMoeda, primeiroVencimento } from '@/lib/dateUtils';
import { acharRecorrentes, normalizar, type Recorrente } from '@/lib/recorrentes';
import type { Categoria, MetodoPagamento } from '@/types';

interface Props {
  contas: { nome: string }[];
  categorias: Categoria[];
  metodos: MetodoPagamento[];
  onCadastrada: () => void;
}

// Só sugere o que se repetiu em 3+ meses: 2 meses ainda pode ser coincidência.
const MIN_MESES = 3;
const MESES_JANELA = 6;
const DISPENSADAS = 'contas-recorrentes-dispensadas';

export default function RecorrentesNaoAgendadas({ contas, categorias, metodos, onCadastrada }: Props) {
  const [sugestoes, setSugestoes] = useState<Recorrente[]>([]);
  const [dispensadas, setDispensadas] = useState<string[]>([]);
  const [salvando, setSalvando] = useState<string | null>(null);

  useEffect(() => {
    setDispensadas(JSON.parse(localStorage.getItem(DISPENSADAS) ?? '[]'));
  }, []);

  useEffect(() => { buscar(); }, [contas]);

  async function buscar() {
    const inicio = new Date();
    inicio.setMonth(inicio.getMonth() - MESES_JANELA);
    const desde = `${inicio.getFullYear()}-${String(inicio.getMonth() + 1).padStart(2, '0')}-01`;

    // Parcelamentos ficam de fora: uma compra em 10x aparece em 10 meses e
    // pareceria conta fixa, mas acaba — virar conta agendada seria errado.
    const { data } = await buscarTudo((de, ate) => supabase
      .from('transacoes')
      .select('descricao, valor, data_fatura, data_transacao, parcela_total, categorias(nome), metodos_pagamento(nome)')
      .gte('data_fatura', desde)
      .lt('valor', 0)
      .or('parcela_total.is.null,parcela_total.lte.1')
      .order('data_fatura', { ascending: false })
      .order('id')
      .range(de, ate));

    const rows = (data ?? []) as unknown as {
      descricao: string; valor: number; data_fatura: string | null; data_transacao: string;
      categorias: { nome: string } | { nome: string }[] | null;
      metodos_pagamento: { nome: string } | { nome: string }[] | null;
    }[];
    const primeiro = <T,>(v: T | T[] | null) => (Array.isArray(v) ? v[0] : v);

    const agendadas = new Set(contas.map(c => normalizar(c.nome)));
    setSugestoes(
      acharRecorrentes(
        rows.map(t => ({
          descricao: t.descricao,
          valor: t.valor,
          data: t.data_fatura ?? t.data_transacao,
          categoria: primeiro(t.categorias)?.nome ?? null,
          metodo: primeiro(t.metodos_pagamento)?.nome ?? null,
        })),
        MIN_MESES,
      ).filter(r => !agendadas.has(r.chave)),
    );
  }

  function dispensar(chave: string) {
    const nova = [...dispensadas, chave];
    setDispensadas(nova);
    localStorage.setItem(DISPENSADAS, JSON.stringify(nova));
  }

  async function cadastrar(r: Recorrente) {
    setSalvando(r.chave);
    const dia = Number(r.ultimaData.slice(8, 10)) || 1;
    const { ano, mes } = primeiroVencimento(dia);
    const erro = await falhou(await supabase.from('contas_agendadas').insert({
      nome: r.descricao,
      // Mensal, não por lançamento: a conta agendada representa o mês inteiro.
      valor_previsto: Number(r.mediaMensal.toFixed(2)),
      dia_vencimento: dia,
      categoria_id: categorias.find(c => c.nome === r.categoria)?.id ?? null,
      metodo_pagamento_id: metodos.find(m => m.nome === r.metodo)?.id ?? null,
      tipo: 'fixo',
      total_parcelas: null,
      mes_inicio: mes,
      ano_inicio: ano,
    }), 'cadastrar');
    setSalvando(null);
    if (!erro) onCadastrada();
  }

  const visiveis = sugestoes.filter(r => !dispensadas.includes(r.chave)).slice(0, 5);
  if (visiveis.length === 0) return null;

  return (
    <div className="rounded-xl border border-primary/25 bg-primary/[0.06] p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Sparkles size={14} className="text-primary" />
        <p className="text-sm font-semibold text-zinc-800 dark:text-white">
          Você paga isto todo mês e não está no calendário
        </p>
      </div>

      <div className="space-y-1.5">
        {visiveis.map(r => (
          <div key={r.chave} className="flex items-center gap-3 rounded-lg bg-white dark:bg-white/[0.04] px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-zinc-800 dark:text-white truncate">{r.descricao}</p>
              <p className="text-xs text-zinc-500 dark:text-[#888] tabular-nums">
                {r.meses} meses · {formatarMoeda(r.mediaMensal)}/mês · último dia {r.ultimaData.slice(8, 10)}
                {r.categoria && ` · ${r.categoria}`}
              </p>
            </div>
            <button
              onClick={() => cadastrar(r)}
              disabled={salvando === r.chave}
              className="flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-medium text-[#131316] disabled:opacity-50 shrink-0"
            >
              {salvando === r.chave ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
              Cadastrar
            </button>
            <button
              onClick={() => dispensar(r.chave)}
              title="Dispensar"
              className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-white shrink-0"
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
