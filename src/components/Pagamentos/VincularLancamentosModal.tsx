'use client';

import { useState, useEffect } from 'react';
import { X, Link2Off, Check, AlertTriangle } from 'lucide-react';
import Portal from '@/components/ui/Portal';
import { supabase } from '@/lib/supabase';
import { formatarMoeda, formatarData } from '@/lib/dateUtils';

export interface Lancamento {
  id: string;
  descricao: string;
  valor: number;
  data_transacao: string;
  categoria_id: string | null;
  metodo_pagamento_id: string | null;
  origem_receita_id: string | null;
  vinculo: string | null;
}

export type TipoVinculo = 'despesa' | 'receita';

const diaIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Janela de datas que conta como "deste mês".
 *
 * Despesa: do dia 1º até o dia 10 do mês seguinte — conta de agosto quitada em 2 de
 * setembro é caso comum, e a linha de pagamentos_mensais já diz a que mês pertence.
 *
 * Receita: 12 dias para cada lado do dia previsto. O vínculo da receita é só o id da
 * recorrente, sem mês nenhum, então as janelas de meses seguidos não podem se tocar —
 * senão o salário que caiu em 2 de setembro marcaria agosto E setembro como recebidos.
 * 25 dias de largura cabem dentro de qualquer mês.
 */
export function janelaVinculo(tipo: TipoVinculo, ano: number, mes: number, diaPrevisto?: number) {
  if (tipo === 'receita' && diaPrevisto != null) {
    const ultimoDia = new Date(ano, mes, 0).getDate();
    const base = new Date(ano, mes - 1, Math.min(diaPrevisto, ultimoDia));
    const de = new Date(base); de.setDate(de.getDate() - 12);
    const ate = new Date(base); ate.setDate(ate.getDate() + 12);
    return { inicio: diaIso(de), fim: diaIso(ate) };
  }
  const limite = new Date(ano, mes, 10);
  return { inicio: `${ano}-${String(mes).padStart(2, '0')}-01`, fim: diaIso(limite) };
}

const CFG = {
  despesa: {
    coluna: 'pagamento_mensal_id',
    /** Campo que aproxima o lançamento do previsto: sobe para o topo da lista. */
    afim: 'categoria_id' as const,
    afimLabel: 'mesma categoria',
    pergunta: 'Quais lançamentos pagaram esta conta? Pode marcar mais de um — o valor pago vira a soma deles. A lista vai até o dia 10 do mês seguinte, para cobrir atraso.',
    vazio: 'Nenhuma despesa lançada neste mês.',
    confirmar: 'Confirmar pagamento',
    semVinculo: 'Marcar como paga sem vincular',
  },
  receita: {
    coluna: 'receita_recorrente_id',
    afim: 'metodo_pagamento_id' as const,
    afimLabel: 'mesma conta',
    pergunta: 'Quais entradas são este recebimento? Pode marcar mais de uma — adiantamento e saldo do mesmo salário, por exemplo. A lista cobre 12 dias antes e depois do dia previsto.',
    vazio: 'Nenhuma entrada neste período.',
    confirmar: 'Confirmar recebimento',
    semVinculo: null,
  },
} satisfies Record<TipoVinculo, unknown>;

interface Props {
  tipo: TipoVinculo;
  titulo: string;
  /** Categoria da conta (despesa) ou conta de crédito da recorrente (receita). */
  afimId: string | null;
  valorPrevisto: number | null;
  ano: number;
  mes: number;
  /** Dia previsto da recorrente — define a janela no modo receita. */
  diaPrevisto?: number;
  /** Marcação já existente, para pré-selecionar o que está vinculado. */
  vinculoId?: string | null;
  /** Palpite do chamador, usado só quando ainda não há nada vinculado. */
  preSelecionados?: string[];
  /** Escolhidos à mão. Lista vazia = desfazer os vínculos / marcar sem vincular. */
  onConfirmar: (lancamentos: Lancamento[]) => void;
  onCancelar: () => void;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export default function VincularLancamentosModal({
  tipo, titulo, afimId, valorPrevisto, ano, mes, diaPrevisto, vinculoId, preSelecionados, onConfirmar, onCancelar,
}: Props) {
  const cfg = CFG[tipo];
  const [lancamentos, setLancamentos] = useState<Lancamento[]>([]);
  const [escolhidos, setEscolhidos] = useState<Set<string>>(new Set());
  const [jaVinculados, setJaVinculados] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => { carregar(); }, [ano, mes]);

  async function carregar() {
    const { inicio, fim } = janelaVinculo(tipo, ano, mes, diaPrevisto);

    const query = supabase
      .from('transacoes')
      .select(`id, descricao, valor, data_transacao, categoria_id, metodo_pagamento_id, origem_receita_id, ${cfg.coluna}`)
      .gte('data_transacao', inicio)
      .lte('data_transacao', fim)
      .order('data_transacao', { ascending: false });

    const { data } = await (tipo === 'receita' ? query.gt('valor', 0) : query.lt('valor', 0));

    const lista = ((data ?? []) as unknown as Record<string, unknown>[])
      .map(l => ({ ...l, vinculo: l[cfg.coluna] ?? null }) as unknown as Lancamento)
      // Pagamento de fatura entra como crédito no extrato do cartão, mas não é receita.
      .filter(l => tipo === 'despesa' || !l.descricao.toLowerCase().includes('pagamento de fatura'));

    // Lançamento afim primeiro: é quase sempre o que se procura.
    setLancamentos([
      ...lista.filter(l => afimId && l[cfg.afim] === afimId),
      ...lista.filter(l => !afimId || l[cfg.afim] !== afimId),
    ]);

    const vinculados = vinculoId ? lista.filter(l => l.vinculo === vinculoId).map(l => l.id) : [];
    setJaVinculados(vinculados.length);
    setEscolhidos(new Set(vinculados.length ? vinculados : (preSelecionados ?? [])));
    setLoading(false);
  }

  function alternar(id: string) {
    setEscolhidos(prev => {
      const proximo = new Set(prev);
      if (proximo.has(id)) proximo.delete(id); else proximo.add(id);
      return proximo;
    });
  }

  const selecionados = lancamentos.filter(l => escolhidos.has(l.id));
  const somaEscolhida = selecionados.reduce((s, l) => s + Math.abs(l.valor), 0);
  const bate = valorPrevisto != null && Math.abs(somaEscolhida - valorPrevisto) < 0.01;
  // Confirmar com nada marcado desfaz os vínculos — só faz sentido se havia algum.
  const podeConfirmar = selecionados.length > 0 || jaVinculados > 0;

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
        onClick={onCancelar}
      >
        <div
          className="card w-full sm:max-w-lg max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-3xl p-5"
          onClick={e => e.stopPropagation()}
        >
          <div className="flex items-start justify-between mb-4 shrink-0">
            <div className="min-w-0">
              <h2 className="text-base font-display font-semibold text-zinc-900 dark:text-white truncate">
                {titulo}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-[#888]">
                {MESES[mes - 1]} de {ano}
                {valorPrevisto != null && ` · previsto ${formatarMoeda(valorPrevisto)}`}
              </p>
            </div>
            <button
              onClick={onCancelar}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors shrink-0"
            >
              <X size={18} />
            </button>
          </div>

          <p className="text-xs text-zinc-500 dark:text-[#888] mb-2 shrink-0">
            {cfg.pergunta}
          </p>

          <div className="flex-1 overflow-y-auto -mx-1 px-1 space-y-1.5">
            {loading ? (
              [...Array(4)].map((_, i) => (
                <div key={i} className="h-12 rounded-xl bg-zinc-100 dark:bg-white/5 animate-pulse" />
              ))
            ) : lancamentos.length === 0 ? (
              <p className="text-center py-8 text-sm text-zinc-400 dark:text-[#555]">
                {cfg.vazio}
              </p>
            ) : (
              lancamentos.map(l => {
                const marcado = escolhidos.has(l.id);
                const afim = !!afimId && l[cfg.afim] === afimId;
                // Já preso a outro previsto: escolher aqui move o vínculo de lá para cá.
                const deOutro = !!l.vinculo && l.vinculo !== vinculoId;
                return (
                  <button
                    key={l.id}
                    onClick={() => alternar(l.id)}
                    className={`w-full flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      marcado
                        ? 'border-primary bg-primary/15'
                        : afim
                          ? 'border-primary/40 bg-primary/[0.07] hover:bg-primary/15'
                          : 'border-zinc-100 dark:border-white/5 bg-zinc-50 dark:bg-white/[0.03] hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className={`shrink-0 w-5 h-5 rounded-md border flex items-center justify-center ${
                      marcado
                        ? 'bg-primary border-primary text-[#131316]'
                        : 'border-zinc-300 dark:border-white/20 text-transparent'
                    }`}>
                      <Check size={13} strokeWidth={3} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-zinc-900 dark:text-white truncate">{l.descricao}</p>
                      <p className="text-[11px] text-zinc-500 dark:text-[#888] tabular-nums">
                        {formatarData(l.data_transacao)}
                        {afim && ` · ${cfg.afimLabel}`}
                        {deOutro && (
                          <span className="text-amber-600 dark:text-amber-400">
                            {' '}· <AlertTriangle size={9} className="inline -mt-0.5" /> já vinculado a outro
                          </span>
                        )}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-zinc-900 dark:text-white tabular-nums shrink-0">
                      {formatarMoeda(Math.abs(l.valor))}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="mt-3 shrink-0 space-y-2">
            {selecionados.length > 0 ? (
              <p className="text-xs text-center text-zinc-600 dark:text-[#B8B8B8] tabular-nums">
                {selecionados.length} lançamento{selecionados.length > 1 ? 's' : ''} ·{' '}
                <strong className="text-zinc-900 dark:text-white">{formatarMoeda(somaEscolhida)}</strong>
                {valorPrevisto != null && (
                  <span className={bate ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                    {' '}de {formatarMoeda(valorPrevisto)} previsto
                  </span>
                )}
              </p>
            ) : jaVinculados > 0 && (
              <p className="text-xs text-center text-amber-600 dark:text-amber-400">
                Nada marcado — confirmar desfaz o vínculo.
              </p>
            )}

            <button
              onClick={() => onConfirmar(selecionados)}
              disabled={!podeConfirmar}
              className="flex items-center justify-center gap-2 w-full rounded-xl py-2.5 text-sm font-medium text-[#131316] disabled:opacity-40 disabled:cursor-not-allowed transition-opacity"
              style={{ background: 'rgb(var(--cor-primaria))' }}
            >
              <Check size={14} />
              {cfg.confirmar}
            </button>

            {cfg.semVinculo && (
              <button
                onClick={() => onConfirmar([])}
                className="flex items-center justify-center gap-2 w-full rounded-xl border border-zinc-200 dark:border-white/10 py-2.5 text-sm text-zinc-600 dark:text-[#B8B8B8] hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
              >
                <Link2Off size={14} />
                {cfg.semVinculo}
                {valorPrevisto != null && ` (${formatarMoeda(valorPrevisto)})`}
              </button>
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}
