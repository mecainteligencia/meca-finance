'use client';

import { useState, useEffect } from 'react';
import { Grid2x2, AlertTriangle, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { formatarMoeda } from '@/lib/dateUtils';
import { chaveCelula, PRIORIDADES_ORDEM, TIPOS_CUSTO, type MatrizPrioridade as Matriz } from '@/lib/painel';
import { useMostrarEmojis } from '@/lib/emojis';
import { PRIORIDADES } from '@/types';

interface Props {
  matriz: Matriz;
  matrizAnterior?: Matriz;
  rotuloMes: string;
}

const ROTULO_TIPO: Record<string, string> = { fixo: 'Fixo', variavel: 'Variável' };

/**
 * O painel é de leitura rápida e comparação de grandezas — centavos só poluem
 * a grade. Os cálculos seguem em centavos; o arredondamento é só na exibição.
 */
const moeda = (valor: number) => formatarMoeda(valor, true);

/**
 * % e valor vs. mês anterior. Aqui todo valor é gasto — subir é ruim (rose),
 * descer é bom (o verde-limão de marca do app), ao contrário do <Trend> de
 * SummaryCards, que colore "subiu" de verde para qualquer métrica.
 */
function Comparativo({ atual, anterior }: { atual: number; anterior: number | undefined }) {
  if (anterior === undefined) return null;
  const diff = atual - anterior;
  if (Math.abs(diff) < 0.005) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] text-zinc-400 dark:text-[#888]">
        <Minus size={9} /> igual ao mês ant.
      </span>
    );
  }
  const subiu = diff > 0;
  // Sem base de comparação (mês anterior zerado): "100%" seria um número
  // inventado, não uma medida real de variação — melhor rotular como novo.
  const rotuloPct = anterior !== 0 ? `${((Math.abs(diff) / Math.abs(anterior)) * 100).toFixed(0)}%` : 'novo';
  return (
    <span className={`inline-flex items-center gap-0.5 text-[10px] font-medium ${subiu ? 'text-rose-600 dark:text-rose-400' : 'text-primary'}`}>
      {subiu ? <TrendingUp size={9} /> : <TrendingDown size={9} />}
      {rotuloPct} · {subiu ? '+' : '−'}{moeda(Math.abs(diff))}
    </span>
  );
}

/** Leitura de cada quadrante — o que dá sentido ao número. */
const LEITURA: Record<string, string> = {
  'fixo:essencial': 'Base',
  'fixo:importante': 'Revisável',
  'fixo:superfluo': 'Assinatura zumbi',
  'variavel:essencial': 'Otimizável',
  'variavel:importante': 'Atenção',
  'variavel:superfluo': 'Corte imediato',
};

function corDa(prioridade: string) {
  return PRIORIDADES.find(p => p.id === prioridade)?.cor ?? 'rgb(var(--cor-neutra))';
}

/** Intensidade do fundo proporcional ao peso da célula, para achar o maior sem ler número. */
function fundoDa(prioridade: string, percentual: number, maiorPercentual: number) {
  if (percentual <= 0) return 'transparent';
  const razao = maiorPercentual > 0 ? percentual / maiorPercentual : 0;
  const alfa = Math.round((0.07 + 0.28 * razao) * 255);
  return `${corDa(prioridade)}${alfa.toString(16).padStart(2, '0')}`;
}

export default function MatrizPrioridade({ matriz, matrizAnterior, rotuloMes }: Props) {
  const [selecionadaBruta, setSelecionada] = useState<string | null>(null);
  const mostrarEmojis = useMostrarEmojis();

  // Se a célula destacada zerou numa atualização, ela deixa de ser clicável e a
  // seleção ficaria presa — sem como desfazer a não ser recarregando a página.
  const selecionada = matriz.celulas.some(
    c => chaveCelula(c.tipoCusto, c.prioridade) === selecionadaBruta && c.valor > 0
  ) ? selecionadaBruta : null;

  useEffect(() => {
    if (!selecionada) return;
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === 'Escape') setSelecionada(null);
    }
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [selecionada]);

  const superfluo = matriz.porPrioridade.find(p => p.prioridade === 'superfluo');
  const superfluoAnterior = matrizAnterior?.porPrioridade.find(p => p.prioridade === 'superfluo');
  const maiorPercentual = Math.max(...matriz.celulas.map(c => c.percentual), 0);

  const cabecalho = (
    <div className="flex items-start justify-between gap-4 mb-5">
      <div className="flex items-center gap-2.5">
        <span className="p-2 rounded-xl bg-zinc-100 dark:bg-white/5">
          <Grid2x2 size={15} className="text-zinc-600 dark:text-primary" />
        </span>
        <div>
          <h2 className="text-base font-display font-semibold text-zinc-900 dark:text-white leading-tight">
            Matriz de Prioridade
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#888] mt-0.5 capitalize">{rotuloMes}</p>
        </div>
      </div>

      {matriz.total > 0 && superfluo && (
        <div className="text-right shrink-0">
          <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 dark:text-[#888]">
            Supérfluo
          </p>
          <p className="text-2xl font-display font-bold tabular-nums text-zinc-900 dark:text-white leading-tight">
            {moeda(superfluo.valor)}
          </p>
          <p className="text-xs font-semibold" style={{ color: corDa('superfluo') }}>
            {superfluo.percentual}% do mês
          </p>
          <div className="mt-0.5 flex justify-end">
            <Comparativo atual={superfluo.valor} anterior={superfluoAnterior?.valor} />
          </div>
        </div>
      )}
    </div>
  );

  if (matriz.total === 0) {
    return (
      <div className="card p-5">
        {cabecalho}
        <div className="text-center py-16">
          <p className="text-4xl mb-3">🗓️</p>
          <p className="text-sm text-zinc-500 dark:text-[#888]">
            Nenhum gasto lançado em <span className="capitalize">{rotuloMes}</span>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="card p-5">
      {cabecalho}

      <div className="grid gap-1.5" style={{ gridTemplateColumns: 'auto repeat(3, minmax(0, 1fr)) auto' }}>
        {/* Cabeçalho de colunas */}
        <div />
        {PRIORIDADES_ORDEM.map(prio => (
          <div key={prio} className="pb-1 text-center">
            <span
              className="text-[10px] font-bold uppercase tracking-widest"
              style={{ color: corDa(prio) }}
            >
              {PRIORIDADES.find(p => p.id === prio)?.label}
            </span>
          </div>
        ))}
        <div className="pb-1 pl-2 text-right">
          <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 dark:text-[#666]">
            Linha
          </span>
        </div>

        {/* Linhas: fixo e variável */}
        {TIPOS_CUSTO.map(tipo => {
          const linha = matriz.porTipoCusto.find(l => l.tipoCusto === tipo)!;
          return (
            <div key={tipo} className="contents">
              <div className="flex items-center pr-2">
                <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 dark:text-[#aaa]">
                  {ROTULO_TIPO[tipo]}
                </span>
              </div>

              {PRIORIDADES_ORDEM.map(prio => {
                const chave = chaveCelula(tipo, prio);
                const celula = matriz.celulas.find(c => c.tipoCusto === tipo && c.prioridade === prio)!;
                const anterior = matrizAnterior?.celulas.find(c => c.tipoCusto === tipo && c.prioridade === prio);
                const vazia = celula.valor === 0;
                const ativa = selecionada === chave;
                const atenuada = selecionada !== null && !ativa;

                // Célula zerada nos dois meses não tem variação a mostrar —
                // "igual ao mês anterior" ali seria ruído sobre um traço.
                const mostraComparativo = !(vazia && (anterior?.valor ?? 0) === 0);

                // Só <span> aqui dentro: o conteúdo de <button> é de frase, e
                // <p>/<ul> são conteúdo de fluxo — HTML inválido dentro do botão.
                const conteudo = (
                  <>
                    <span className="block text-base font-display font-bold tabular-nums text-zinc-900 dark:text-white leading-tight">
                      {vazia ? '—' : moeda(celula.valor)}
                    </span>
                    <span className="block text-xs font-semibold tabular-nums mt-0.5" style={{ color: corDa(prio) }}>
                      {celula.percentual}%
                    </span>
                    {mostraComparativo && (
                      <span className="block mt-1">
                        <Comparativo atual={celula.valor} anterior={anterior?.valor} />
                      </span>
                    )}
                    <span className="block text-[10px] text-zinc-400 dark:text-[#777] mt-1.5 uppercase tracking-wide">
                      {LEITURA[chave]}
                    </span>
                    {celula.categorias.length > 0 && (
                      <span className="block mt-1">
                        {celula.categorias.slice(0, 3).map(c => (
                          <span key={c.nome} className="block text-[11px] text-zinc-600 dark:text-[#999] truncate">
                            {mostrarEmojis && c.icone ? `${c.icone} ${c.nome}` : c.nome}
                          </span>
                        ))}
                        {celula.categorias.length > 3 && (
                          <span className="block text-[11px] text-zinc-500 dark:text-[#999]">
                            +{celula.categorias.length - 3}
                          </span>
                        )}
                      </span>
                    )}
                  </>
                );

                const classe = `min-h-[112px] rounded-xl border p-3 text-left transition-all duration-200 ${
                  ativa
                    ? 'border-zinc-300 dark:border-white/25 shadow-sm'
                    : 'border-zinc-200/70 dark:border-white/5'
                } ${atenuada ? 'opacity-40' : 'opacity-100'}`;

                const estilo = { background: fundoDa(prio, celula.percentual, maiorPercentual) };

                if (vazia) {
                  return <div key={chave} className={classe} style={estilo}>{conteudo}</div>;
                }

                return (
                  <button
                    key={chave}
                    type="button"
                    aria-pressed={ativa}
                    onClick={() => setSelecionada(prev => (prev === chave ? null : chave))}
                    className={`${classe} hover:border-zinc-300 dark:hover:border-white/20`}
                    style={estilo}
                  >
                    {conteudo}
                  </button>
                );
              })}

              {/* Subtotal da linha */}
              <div className="flex flex-col justify-center pl-2 text-right">
                <p className="text-sm font-display font-bold tabular-nums text-zinc-900 dark:text-white">
                  {moeda(linha.valor)}
                </p>
                <p className="text-xs font-semibold tabular-nums text-zinc-500 dark:text-[#888]">
                  {linha.percentual}%
                </p>
                <div className="mt-0.5">
                  <Comparativo
                    atual={linha.valor}
                    anterior={matrizAnterior?.porTipoCusto.find(l => l.tipoCusto === tipo)?.valor}
                  />
                </div>
              </div>
            </div>
          );
        })}

        {/* Subtotais de coluna + total geral */}
        <div className="flex items-center pr-2 pt-2 border-t border-zinc-200/70 dark:border-white/5">
          <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 dark:text-[#666]">
            Coluna
          </span>
        </div>
        {PRIORIDADES_ORDEM.map(prio => {
          const coluna = matriz.porPrioridade.find(c => c.prioridade === prio)!;
          return (
            <div key={prio} className="pt-2 text-center border-t border-zinc-200/70 dark:border-white/5">
              <p className="text-sm font-display font-bold tabular-nums text-zinc-900 dark:text-white">
                {moeda(coluna.valor)}
              </p>
              <p className="text-xs font-semibold tabular-nums" style={{ color: corDa(prio) }}>
                {coluna.percentual}%
              </p>
              <div className="mt-0.5 flex justify-center">
                <Comparativo
                  atual={coluna.valor}
                  anterior={matrizAnterior?.porPrioridade.find(c => c.prioridade === prio)?.valor}
                />
              </div>
            </div>
          );
        })}
        <div className="pt-2 pl-2 text-right border-t border-zinc-200/70 dark:border-white/5">
          <p className="text-sm font-display font-bold tabular-nums text-zinc-900 dark:text-white">
            {moeda(matriz.total)}
          </p>
          <p className="text-xs font-semibold tabular-nums text-zinc-500 dark:text-[#888]">100%</p>
          <div className="mt-0.5 flex justify-end">
            <Comparativo atual={matriz.total} anterior={matrizAnterior?.total} />
          </div>
        </div>
      </div>

      {/* Só aparece quando existe gasto sem categoria: se ela crescer, os demais
          percentuais estão subestimados e isso precisa ficar visível. */}
      {matriz.naoClassificado.valor > 0 && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-500/20 bg-amber-500/[0.07] px-3 py-2">
          <AlertTriangle size={13} className="shrink-0 text-amber-500 dark:text-amber-400" />
          <span className="flex-1 text-xs text-amber-700 dark:text-amber-300">
            Não classificado — gastos sem categoria, fora da grade
          </span>
          <span className="text-xs font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {moeda(matriz.naoClassificado.valor)} · {matriz.naoClassificado.percentual}%
          </span>
        </div>
      )}

      <p className="mt-3 text-[11px] text-zinc-400 dark:text-[#666]">
        Percentuais sobre o total de gastos do mês. Clique numa célula para destacá-la.
      </p>
    </div>
  );
}
