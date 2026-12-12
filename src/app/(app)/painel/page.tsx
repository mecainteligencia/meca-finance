'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Monitor, AlertTriangle, RefreshCw } from 'lucide-react';
import MatrizPrioridade from '@/components/Painel/MatrizPrioridade';
import HistoricoPrioridade from '@/components/Painel/HistoricoPrioridade';
import { supabase, buscarTudo } from '@/lib/supabase';
import { mesAtual, nomeMes, nomeMesCurto, isoMes } from '@/lib/dateUtils';
import { montarMatriz, montarHistoricoPrioridade, type MatrizPrioridade as Matriz, type PontoHistoricoPrioridade } from '@/lib/painel';
import { useTelaGrande } from '@/lib/useTelaGrande';
import type { Transacao } from '@/types';

const VAZIA: Matriz = montarMatriz([]);
const JANELA_HISTORICO = 6;

function rangeDoMes(ano: number, mes: number) {
  const mm = String(mes).padStart(2, '0');
  return {
    inicio: `${ano}-${mm}-01`,
    fim: `${ano}-${mm}-${new Date(ano, mes, 0).getDate()}`,
  };
}

/** Últimos `n` meses terminando em ano/mes, do mais antigo ao mais recente. */
function ultimosNMeses(n: number, ano: number, mes: number) {
  const meses: { ano: number; mes: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(ano, mes - 1 - i, 1);
    meses.push({ ano: d.getFullYear(), mes: d.getMonth() + 1 });
  }
  return meses;
}

export default function PainelPage() {
  const telaGrande = useTelaGrande();
  const [matriz, setMatriz] = useState<Matriz>(VAZIA);
  const [matrizAnterior, setMatrizAnterior] = useState<Matriz | undefined>(undefined);
  const [historicoFixo, setHistoricoFixo] = useState<PontoHistoricoPrioridade[]>([]);
  const [historicoVariavel, setHistoricoVariavel] = useState<PontoHistoricoPrioridade[]>([]);
  const [periodo, setPeriodo] = useState(mesAtual);
  const [erro, setErro] = useState(false);
  const [loading, setLoading] = useState(true);

  // Sequência da requisição: descarta resposta que chegou fora de ordem, para
  // duas atualizações seguidas não deixarem o dado mais velho na tela.
  const requisicao = useRef(0);

  // `silencioso` mantém os valores anteriores na tela durante a atualização,
  // para o painel não piscar quando a aba volta a receber foco.
  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setLoading(true);
    const seq = ++requisicao.current;

    // Lê o relógio a cada carga: o painel fica aberto por dias, e sem isso
    // continuaria no mês anterior depois da virada.
    const { ano, mes } = mesAtual();
    const meses = ultimosNMeses(JANELA_HISTORICO, ano, mes);
    const { inicio } = rangeDoMes(meses[0].ano, meses[0].mes);
    const { fim } = rangeDoMes(ano, mes);

    // Uma janela de 6 meses cobre o mês atual, o anterior (para o comparativo)
    // e o histórico dos gráficos — tudo numa única ida ao banco.
    // Paginado: o banco devolve no máximo 1000 linhas por consulta.
    const { data, error } = await buscarTudo((de, ate) => supabase
      .from('transacoes')
      .select('*, categorias(*)')
      .gte('data_fatura', inicio)
      .lte('data_fatura', fim)
      .order('id')
      .range(de, ate));

    if (seq !== requisicao.current) return; // resposta obsoleta

    if (error) {
      // Sem isso a falha viraria "nenhum gasto lançado" — uma resposta
      // plausível e errada, que é pior do que assumir que não sabe.
      setErro(true);
      setLoading(false);
      return;
    }

    const transacoes = (data ?? []) as Transacao[];
    const baldes = meses.map(m => ({
      rotulo: nomeMesCurto(m.mes, m.ano),
      transacoes: transacoes.filter(t => t.data_fatura?.startsWith(isoMes(m.ano, m.mes))),
    }));

    const historico = montarHistoricoPrioridade(baldes);

    setErro(false);
    setPeriodo({ ano, mes });
    setMatriz(montarMatriz(baldes[baldes.length - 1].transacoes));
    setMatrizAnterior(montarMatriz(baldes[baldes.length - 2].transacoes));
    setHistoricoFixo(historico.fixo);
    setHistoricoVariavel(historico.variavel);
    setLoading(false);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  useEffect(() => {
    function aoVoltar() {
      if (document.visibilityState === 'visible') carregar(true);
    }
    document.addEventListener('visibilitychange', aoVoltar);
    return () => document.removeEventListener('visibilitychange', aoVoltar);
  }, [carregar]);

  return (
    <>
      {/* Desktop: o painel. A leitura depende de ver a grade inteira de uma vez.
          Só um dos blocos é montado: escondidos por CSS, os gráficos pesavam no celular. */}
      {telaGrande === true && (
      <div className="hidden lg:block p-8 w-full min-w-0">
        {loading ? (
          <div className="card p-5">
            <div className="h-6 w-56 rounded-lg bg-zinc-200 dark:bg-white/10 animate-pulse" />
            <div className="mt-5 grid grid-cols-3 gap-1.5">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-[112px] rounded-xl bg-zinc-100 dark:bg-white/5 animate-pulse" />
              ))}
            </div>
          </div>
        ) : erro ? (
          <div className="card p-5">
            <div className="flex flex-col items-center text-center py-16 gap-3">
              <span className="p-3 rounded-2xl bg-rose-500/10">
                <AlertTriangle size={20} className="text-rose-500 dark:text-rose-400" />
              </span>
              <p className="text-sm font-semibold text-zinc-800 dark:text-white">
                Não foi possível carregar os gastos do mês
              </p>
              <p className="text-xs text-zinc-500 dark:text-[#888] max-w-[320px]">
                Os números abaixo não seriam confiáveis, então nada é exibido. Verifique a conexão e tente de novo.
              </p>
              <button
                onClick={() => carregar()}
                className="mt-1 flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-sm font-semibold
                           border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-white
                           hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
              >
                <RefreshCw size={13} /> Tentar de novo
              </button>
            </div>
          </div>
        ) : (
          <>
            <MatrizPrioridade matriz={matriz} matrizAnterior={matrizAnterior} rotuloMes={nomeMes(periodo.mes, periodo.ano)} />
            <HistoricoPrioridade historicoFixo={historicoFixo} historicoVariavel={historicoVariavel} />
          </>
        )}
      </div>
      )}

      {/* Mobile: sem layout alternativo — a matriz não cabe numa tela estreita. */}
      {telaGrande === false && (
      <div className="lg:hidden flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <span className="p-3 rounded-2xl bg-zinc-100 dark:bg-white/5">
          <Monitor size={22} className="text-zinc-500 dark:text-[#888]" />
        </span>
        <p className="text-sm font-semibold text-zinc-800 dark:text-white">Abra no computador</p>
        <p className="text-xs text-zinc-500 dark:text-[#888] max-w-[260px]">
          O Dashboard mostra a matriz de prioridade inteira de uma vez, e precisa de uma tela grande.
        </p>
      </div>
      )}
    </>
  );
}
