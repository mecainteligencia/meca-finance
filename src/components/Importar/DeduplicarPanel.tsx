'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, ScanSearch, Trash2 } from 'lucide-react';
import { supabase, buscarTudo } from '@/lib/supabase';
import { apagarTransacoes } from '@/lib/pagamentos';
import { formatarMoeda } from '@/lib/dateUtils';
import { normalizarTexto } from '@/lib/csvImport';
import type { MetodoPagamento } from '@/types';

interface DuplicataPar {
  idManter: string;
  idExcluir: string;
  descricao: string;
  detalhe: string;        // "3/12 · Jul/26" (parcela) ou "11/07/2026" (avulso)
  valorManter: number;
  valorExcluir: number;
  fonteManter: string;
  fonteExcluir: string;
  contaManter: string;
  contaExcluir: string;
}

interface Linha {
  id: string;
  descricao: string;
  valor: number;
  data_transacao: string;
  data_fatura: string | null;
  parcela_num: number | null;
  parcela_total: number | null;
  hash_importacao: string | null;
  origem_importacao: string | null;
  origem_receita_id: string | null;
  categoria_id: string | null;
  metodo_pagamento_id: string;
  created_at: string;
}

interface Props {
  metodos: MetodoPagamento[];
}

const CAMPOS =
  'id, descricao, valor, data_transacao, data_fatura, parcela_num, parcela_total, ' +
  'hash_importacao, origem_importacao, origem_receita_id, categoria_id, metodo_pagamento_id, created_at';

const MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
function rotuloMes(data: string) {
  const [y, m] = data.split('-');
  return `${MESES[parseInt(m) - 1]}/${y.slice(2)}`;
}

function agrupar(lista: Linha[], chave: (l: Linha) => string) {
  const grupos = new Map<string, Linha[]>();
  for (const l of lista) {
    const k = chave(l);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k)!.push(l);
  }
  return [...grupos.values()].filter(g => g.length > 1);
}

export default function DeduplicarPanel({ metodos }: Props) {
  const [estado, setEstado] = useState<'idle' | 'verificando' | 'resultado' | 'removendo' | 'concluido'>('idle');
  const [pares, setPares] = useState<DuplicataPar[]>([]);
  const [removidos, setRemovidos] = useState(0);

  const nomeConta = (id: string) => metodos.find(m => m.id === id)?.nome ?? 'Conta';
  const fonte = (l: Linha) =>
    l.hash_importacao?.startsWith('parcela|') ? 'pré-gerado' : (l.origem_importacao ?? 'lançamento manual');

  async function verificar() {
    setEstado('verificando');
    setPares([]);

    const [{ data: comParcela }, { data: semParcela }] = await Promise.all([
      buscarTudo((de, ate) => supabase.from('transacoes').select(CAMPOS).not('parcela_num', 'is', null).order('id').range(de, ate)),
      buscarTudo((de, ate) => supabase.from('transacoes').select(CAMPOS).is('parcela_num', null).order('id').range(de, ate)),
    ]);

    const duplicatas: DuplicataPar[] = [];

    // (a) Parcelas geradas mais de uma vez: mesmo cartão, mesma parcela, mesmo mês de fatura.
    for (const grupo of agrupar((comParcela ?? []) as unknown as Linha[], l =>
      `${l.metodo_pagamento_id}|${l.descricao}|${l.parcela_num}|${l.parcela_total}|${(l.data_fatura ?? '').slice(0, 7)}`
    )) {
      // Mantém o import real (não pré-gerado); depois o mais recente.
      grupo.sort((a, b) => {
        const real = (l: Linha) => (l.hash_importacao?.startsWith('parcela|') ? 1 : 0);
        return real(a) - real(b) || new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
      const manter = grupo[0];
      for (const excluir of grupo.slice(1)) {
        duplicatas.push(par(manter, excluir, `${manter.parcela_num}/${manter.parcela_total} · ${rotuloMes(manter.data_fatura ?? manter.data_transacao)}`));
      }
    }

    // (b) Lançamentos avulsos: mesma descrição, valor e data. Ignora a conta de propósito —
    // o caso comum é o MESMO extrato importado duas vezes (períodos que se sobrepõem, ou a
    // conta errada escolhida numa delas), e o hash inclui a conta, então nunca pega isso.
    for (const grupo of agrupar((semParcela ?? []) as unknown as Linha[], l =>
      `${normalizarTexto(l.descricao)}|${Math.round(l.valor * 100)}|${l.data_transacao}`
    )) {
      // Sub-agrupa por fonte (arquivo + conta). Repetição DENTRO da mesma fonte é legítima —
      // são de fato dois recebimentos iguais no mesmo dia, e o ordinal do import já cuidou disso.
      // Só é duplicata o que aparece em mais de uma fonte.
      const porFonte = new Map<string, Linha[]>();
      for (const l of grupo) {
        const k = `${l.origem_importacao ?? 'manual'}|${l.metodo_pagamento_id}`;
        if (!porFonte.has(k)) porFonte.set(k, []);
        porFonte.get(k)!.push(l);
      }
      if (porFonte.size < 2) continue;

      // Fonte a manter: a que tem mais linhas (cobertura maior do mesmo dia); empate →
      // a que já foi classificada (origem/categoria preenchida); depois a mais antiga.
      const fontes = [...porFonte.values()].sort((a, b) => {
        const classificada = (g: Linha[]) => (g.some(l => l.origem_receita_id || l.categoria_id) ? 0 : 1);
        return b.length - a.length
          || classificada(a) - classificada(b)
          || new Date(a[0].created_at).getTime() - new Date(b[0].created_at).getTime();
      });

      const manterLista = fontes[0];
      const detalhe = manterLista[0].data_transacao.split('-').reverse().join('/');
      for (const outra of fontes.slice(1)) {
        outra.forEach((excluir, i) => {
          duplicatas.push(par(manterLista[Math.min(i, manterLista.length - 1)], excluir, detalhe));
        });
      }
    }

    setPares(duplicatas);
    setEstado('resultado');
  }

  function par(manter: Linha, excluir: Linha, detalhe: string): DuplicataPar {
    return {
      idManter: manter.id,
      idExcluir: excluir.id,
      descricao: manter.descricao,
      detalhe,
      valorManter: manter.valor,
      valorExcluir: excluir.valor,
      fonteManter: fonte(manter),
      fonteExcluir: fonte(excluir),
      contaManter: nomeConta(manter.metodo_pagamento_id),
      contaExcluir: nomeConta(excluir.metodo_pagamento_id),
    };
  }

  async function removerDuplicatas() {
    if (!pares.length) return;
    setEstado('removendo');
    const ids = [...new Set(pares.map(p => p.idExcluir))];
    const { error } = await apagarTransacoes('id', ids);
    if (!error) {
      setRemovidos(ids.length);
      setPares([]);
      setEstado('concluido');
    } else {
      setEstado('resultado');
    }
  }

  return (
    <div className="card p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">Identificar Duplicatas</h3>
          <p className="text-xs text-zinc-500 dark:text-[#888] mt-0.5">
            Detecta parcelas geradas mais de uma vez e lançamentos repetidos entre extratos
          </p>
        </div>
        <span className="p-2 rounded-xl bg-amber-500/10">
          <ScanSearch size={16} className="text-amber-500" />
        </span>
      </div>

      {estado === 'idle' && (
        <button
          onClick={verificar}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-zinc-100 dark:bg-white/5 hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-700 dark:text-zinc-300 text-sm font-medium transition-colors"
        >
          <ScanSearch size={15} /> Verificar banco de dados
        </button>
      )}

      {estado === 'verificando' && (
        <div className="flex items-center justify-center gap-2 py-4 text-zinc-500 dark:text-zinc-400 text-sm">
          <Loader2 size={16} className="animate-spin" /> Analisando transações...
        </div>
      )}

      {estado === 'resultado' && (
        <>
          {pares.length === 0 ? (
            <div className="flex items-center gap-2 py-3 px-4 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-sm">
              <CheckCircle2 size={16} /> Nenhuma duplicata encontrada.
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 py-3 px-4 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 text-sm">
                <AlertTriangle size={15} />
                {pares.length} entrada{pares.length > 1 ? 's duplicadas' : ' duplicada'} encontrada{pares.length > 1 ? 's' : ''}
              </div>

              <div className="divide-y divide-zinc-200/60 dark:divide-white/5 rounded-xl border border-zinc-200 dark:border-white/8 overflow-hidden max-h-[420px] overflow-y-auto">
                {pares.map((p, i) => (
                  <div key={i} className="p-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-zinc-900 dark:text-white text-sm truncate">{p.descricao}</span>
                      <span className="text-zinc-500 dark:text-[#888] shrink-0">{p.detalhe}</span>
                    </div>
                    <div className="flex gap-4">
                      <div className="flex-1 min-w-0 rounded-lg bg-emerald-500/8 dark:bg-emerald-500/10 px-2.5 py-1.5">
                        <p className="text-emerald-700 dark:text-emerald-400 font-medium mb-0.5">Manter</p>
                        <p className="text-zinc-700 dark:text-zinc-300 tabular-nums">{formatarMoeda(Math.abs(p.valorManter))} · {p.contaManter}</p>
                        <p className="text-zinc-400 dark:text-zinc-500 truncate">{p.fonteManter}</p>
                      </div>
                      <div className="flex-1 min-w-0 rounded-lg bg-rose-500/8 dark:bg-rose-500/10 px-2.5 py-1.5">
                        <p className="text-rose-600 dark:text-rose-400 font-medium mb-0.5">Remover</p>
                        <p className="text-zinc-700 dark:text-zinc-300 tabular-nums">{formatarMoeda(Math.abs(p.valorExcluir))} · {p.contaExcluir}</p>
                        <p className="text-zinc-400 dark:text-zinc-500 truncate">{p.fonteExcluir}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <button
                onClick={removerDuplicatas}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-sm font-semibold transition-colors"
              >
                <Trash2 size={14} /> Remover {pares.length} duplicata{pares.length > 1 ? 's' : ''}
              </button>
            </>
          )}

          <button
            onClick={verificar}
            className="w-full text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors py-1"
          >
            Verificar novamente
          </button>
        </>
      )}

      {estado === 'removendo' && (
        <div className="flex items-center justify-center gap-2 py-4 text-zinc-500 dark:text-zinc-400 text-sm">
          <Loader2 size={16} className="animate-spin" /> Removendo duplicatas...
        </div>
      )}

      {estado === 'concluido' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 py-3 px-4 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-sm">
            <CheckCircle2 size={16} /> {removidos} duplicata{removidos > 1 ? 's removidas' : ' removida'} com sucesso.
          </div>
          <button
            onClick={() => setEstado('idle')}
            className="w-full text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors py-1"
          >
            Verificar novamente
          </button>
        </div>
      )}
    </div>
  );
}
