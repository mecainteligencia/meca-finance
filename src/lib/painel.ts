import type { Prioridade, TipoCusto, Transacao } from '@/types';

/** Uma das seis interseções da grade (tipo de custo × prioridade). */
export interface CelulaMatriz {
  tipoCusto: TipoCusto;
  prioridade: Prioridade;
  valor: number;
  percentual: number;
  /** Categorias que compõem a célula, da maior para a menor. */
  categorias: { nome: string; icone: string; valor: number }[];
}

export interface MatrizPrioridade {
  /** Sempre 6 posições, inclusive as de valor zero — a grade não muda de forma entre meses. */
  celulas: CelulaMatriz[];
  porTipoCusto: { tipoCusto: TipoCusto; valor: number; percentual: number }[];
  porPrioridade: { prioridade: Prioridade; valor: number; percentual: number }[];
  /** Gastos sem categoria: entram no total, mas em nenhuma célula. */
  naoClassificado: { valor: number; percentual: number };
  /** Total de gastos do mês — denominador único de todos os percentuais. */
  total: number;
}

export const TIPOS_CUSTO: TipoCusto[] = ['fixo', 'variavel'];
export const PRIORIDADES_ORDEM: Prioridade[] = ['essencial', 'importante', 'superfluo'];

export function chaveCelula(tipoCusto: TipoCusto, prioridade: Prioridade) {
  return `${tipoCusto}:${prioridade}`;
}

/**
 * Cópia do helper privado de src/app/dashboard/page.tsx.
 * Pagamento de fatura é movimento interno: contá-lo duplicaria o gasto do cartão.
 * Se a regra mudar lá, precisa mudar aqui também.
 */
export function isPagamentoFatura(t: Transacao) {
  return t.descricao.toLowerCase().includes('pagamento de fatura');
}

/**
 * Percentuais inteiros somando exatamente `alvoDesejado` (por padrão, a fatia
 * que o conjunto representa do total), pelo método do maior resto: arredonda
 * todos para baixo e distribui os pontos que faltam entre as maiores partes
 * fracionárias. Sem isso, 62,5% e 37,5% virariam 63 e 38 — 101 no total.
 *
 * `alvoDesejado` existe para que linhas e colunas fechem contra um percentual
 * de não classificado já fixado, em vez de cada conjunto arredondá-lo por conta
 * própria e chegar a valores diferentes.
 */
export function percentuaisMaiorResto(valores: number[], total: number, alvoDesejado?: number): number[] {
  const zeros = valores.map(() => 0);
  if (total <= 0) return zeros;
  const soma = valores.reduce((s, v) => s + v, 0);
  if (soma <= 0) return zeros;

  const exatos = valores.map(v => (v / total) * 100);
  const base = exatos.map(Math.floor);
  const alvo = alvoDesejado ?? Math.round((soma / total) * 100);
  let falta = alvo - base.reduce((s, v) => s + v, 0);

  const ordem = exatos
    .map((e, i) => ({ i, resto: e - Math.floor(e) }))
    .sort((a, b) => b.resto - a.resto)
    .map(o => o.i);

  // Sobrou: soma para quem tem o maior resto. O módulo garante o fechamento
  // exato mesmo se faltar mais pontos do que há posições.
  for (let k = 0; falta > 0; k++, falta--) {
    base[ordem[k % ordem.length]]++;
  }

  // Passou: tira de quem tem o menor resto, nunca deixando negativo.
  for (let k = 0; falta < 0 && k < ordem.length * 2; k++) {
    const i = ordem[ordem.length - 1 - (k % ordem.length)];
    if (base[i] > 0) { base[i]--; falta++; }
  }

  return base;
}

/**
 * Agrega os gastos do mês nas seis células, com subtotais marginais.
 * Só despesas (valor < 0), sem pagamento de fatura. Gasto à vista e de cartão
 * entram indistintamente — a célula sai da categoria, não do método.
 */
export function montarMatriz(transacoes: Transacao[]): MatrizPrioridade {
  const baldes = new Map<string, { valor: number; categorias: Map<string, { icone: string; valor: number }> }>();
  for (const tipo of TIPOS_CUSTO) {
    for (const prio of PRIORIDADES_ORDEM) {
      baldes.set(chaveCelula(tipo, prio), { valor: 0, categorias: new Map() });
    }
  }

  let naoClassificado = 0;
  let total = 0;

  for (const t of transacoes) {
    if (t.valor >= 0 || isPagamentoFatura(t)) continue;

    const abs = Math.abs(t.valor);
    total += abs;

    const cat = t.categorias;
    const balde = cat ? baldes.get(chaveCelula(cat.tipo_custo, cat.prioridade)) : undefined;
    if (!balde) {
      // Sem categoria, ou com tipo/prioridade fora do esperado: nada some do total.
      naoClassificado += abs;
      continue;
    }

    balde.valor += abs;
    const acumulado = balde.categorias.get(cat!.nome);
    balde.categorias.set(cat!.nome, { icone: cat!.icone ?? '', valor: (acumulado?.valor ?? 0) + abs });
  }

  const celulas = TIPOS_CUSTO.flatMap(tipoCusto =>
    PRIORIDADES_ORDEM.map(prioridade => {
      const balde = baldes.get(chaveCelula(tipoCusto, prioridade))!;
      return {
        tipoCusto,
        prioridade,
        valor: balde.valor,
        percentual: 0,
        categorias: [...balde.categorias.entries()]
          .map(([nome, { icone, valor }]) => ({ nome, icone, valor }))
          .sort((a, b) => b.valor - a.valor),
      };
    })
  );

  const porTipoCusto = TIPOS_CUSTO.map(tipoCusto => ({
    tipoCusto,
    valor: celulas.filter(c => c.tipoCusto === tipoCusto).reduce((s, c) => s + c.valor, 0),
    percentual: 0,
  }));

  const porPrioridade = PRIORIDADES_ORDEM.map(prioridade => ({
    prioridade,
    valor: celulas.filter(c => c.prioridade === prioridade).reduce((s, c) => s + c.valor, 0),
    percentual: 0,
  }));

  // O percentual do não classificado é arredondado UMA vez, no conjunto das
  // células, e vira valor fixo para os outros dois. Calcular por conjunto faria
  // cada um chegar a um número diferente, e as linhas na tela somariam 99 ou 101.
  const pctCelulas = percentuaisMaiorResto([...celulas.map(c => c.valor), naoClassificado], total);
  const pctNaoClassificado = pctCelulas[pctCelulas.length - 1];
  const alvoDaGrade = 100 - pctNaoClassificado;

  const pctLinhas = percentuaisMaiorResto(porTipoCusto.map(l => l.valor), total, alvoDaGrade);
  const pctColunas = percentuaisMaiorResto(porPrioridade.map(c => c.valor), total, alvoDaGrade);

  celulas.forEach((c, i) => { c.percentual = pctCelulas[i]; });
  porTipoCusto.forEach((l, i) => { l.percentual = pctLinhas[i]; });
  porPrioridade.forEach((c, i) => { c.percentual = pctColunas[i]; });

  return {
    celulas,
    porTipoCusto,
    porPrioridade,
    naoClassificado: { valor: naoClassificado, percentual: pctNaoClassificado },
    total,
  };
}

export interface PontoHistoricoPrioridade {
  mes: string;
  essencial: number;
  importante: number;
  superfluo: number;
}

/**
 * Histórico mensal de gastos por prioridade, separado por tipo de custo — a
 * base dos gráficos de linha abaixo da matriz. Roda montarMatriz uma vez por
 * mês (ela já calcula fixo e variável juntos) em vez de uma vez por tipo.
 */
export function montarHistoricoPrioridade(
  meses: { rotulo: string; transacoes: Transacao[] }[]
): Record<TipoCusto, PontoHistoricoPrioridade[]> {
  const historico: Record<TipoCusto, PontoHistoricoPrioridade[]> = { fixo: [], variavel: [] };

  for (const { rotulo, transacoes } of meses) {
    const matriz = montarMatriz(transacoes);
    const pontos: Record<TipoCusto, PontoHistoricoPrioridade> = {
      fixo: { mes: rotulo, essencial: 0, importante: 0, superfluo: 0 },
      variavel: { mes: rotulo, essencial: 0, importante: 0, superfluo: 0 },
    };
    for (const c of matriz.celulas) {
      pontos[c.tipoCusto][c.prioridade] = c.valor;
    }
    historico.fixo.push(pontos.fixo);
    historico.variavel.push(pontos.variavel);
  }

  return historico;
}
