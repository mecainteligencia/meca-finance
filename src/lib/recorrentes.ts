/**
 * Despesas que se repetem mês a mês, derivadas do próprio histórico.
 * Usado pelo chat (sugerir valor/categoria/método), pelas Contas a Pagar
 * (o que ainda não foi lançado) e pelo Importar (categorizar pelo hábito).
 */

export interface LancamentoHistorico {
  descricao: string;
  valor: number;
  data: string;                 // YYYY-MM-DD
  categoria?: string | null;
  metodo?: string | null;
}

export interface Recorrente {
  chave: string;
  descricao: string;            // a descrição da ocorrência mais recente
  meses: number;                // em quantos meses distintos apareceu
  ocorrencias: number;          // quantos lançamentos no total
  ultimoValor: number;          // sempre positivo
  ultimaData: string;
  /** Média por lançamento. Use para comparar com UM gasto isolado. */
  media: number;
  /** Média por mês (total ÷ meses distintos). Use para previsão e para
   *  sugerir valor de conta mensal — "mercado" cai 4x no mês e `media` não veria isso. */
  mediaMensal: number;
  categoria: string | null;     // a mais usada
  metodo: string | null;
}

/** Chave de agrupamento: sem acento, sem número, sem pontuação.
 *  "Conta de Luz 08/2026" e "conta de luz" viram a mesma coisa. */
export function normalizar(descricao: string): string {
  return descricao
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function maisFrequente(valores: (string | null | undefined)[]): string | null {
  const contagem: Record<string, number> = {};
  for (const v of valores) if (v) contagem[v] = (contagem[v] ?? 0) + 1;
  return Object.entries(contagem).sort(([, a], [, b]) => b - a)[0]?.[0] ?? null;
}

/** Agrupa despesas por descrição normalizada e devolve as que aparecem em
 *  `minMeses` ou mais meses distintos, da mais frequente para a menos. */
export function acharRecorrentes(historico: LancamentoHistorico[], minMeses = 2): Recorrente[] {
  const grupos: Record<string, LancamentoHistorico[]> = {};
  for (const t of historico) {
    if (t.valor >= 0) continue;
    const chave = normalizar(t.descricao);
    if (chave.length < 3) continue;
    (grupos[chave] ??= []).push(t);
  }

  return Object.entries(grupos)
    .map(([chave, itens]) => {
      const ordenados = [...itens].sort((a, b) => b.data.localeCompare(a.data));
      const meses = new Set(ordenados.map(t => t.data.slice(0, 7))).size;
      const total = ordenados.reduce((s, t) => s + Math.abs(t.valor), 0);
      return {
        chave,
        descricao: ordenados[0].descricao,
        meses,
        ocorrencias: ordenados.length,
        ultimoValor: Math.abs(ordenados[0].valor),
        ultimaData: ordenados[0].data,
        media: total / ordenados.length,
        mediaMensal: total / meses,
        categoria: maisFrequente(ordenados.map(t => t.categoria)),
        metodo: maisFrequente(ordenados.map(t => t.metodo)),
      };
    })
    .filter(r => r.meses >= minMeses)
    .sort((a, b) => b.meses - a.meses || b.ultimoValor - a.ultimoValor);
}

/** Uma linha por recorrente, para injetar em prompt. */
export function formatarParaPrompt(recorrentes: Recorrente[], limite = 25): string[] {
  return recorrentes.slice(0, limite).map(r =>
    `${r.descricao} | ${r.meses} meses | último R$ ${r.ultimoValor.toFixed(2)} em ${r.ultimaData}`
    + ` | média por lançamento R$ ${r.media.toFixed(2)}`
    + (r.ocorrencias > r.meses ? ` | média por mês R$ ${r.mediaMensal.toFixed(2)}` : '')
    + (r.categoria ? ` | categoria ${r.categoria}` : '')
    + (r.metodo ? ` | método ${r.metodo}` : '')
  );
}
