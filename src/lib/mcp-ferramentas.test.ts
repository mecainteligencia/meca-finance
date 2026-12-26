import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'http://localhost';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'teste';
});
import { FERRAMENTAS } from './mcp-ferramentas';

type Linha = Record<string, unknown>;

/** Banco de mentira: só os filtros que as ferramentas usam, com o corte de 1000 linhas do PostgREST. */
function banco(tabelas: Record<string, Linha[]>): SupabaseClient {
  const from = (nome: string) => {
    let linhas = [...(tabelas[nome] ?? [])];
    const v = (l: Linha, c: string) => c.split('.').reduce<unknown>((o, k) => (o as Linha)?.[k], l) as never;
    const filtrar = (f: (l: Linha) => boolean) => { linhas = linhas.filter(f); return q; };
    let faixa: [number, number] = [0, 999];
    const ordens: [string, boolean][] = [];
    const q: Record<string, unknown> = {
      select: () => q,
      order: (c: string, o?: { ascending: boolean }) => { ordens.push([c, o?.ascending ?? true]); return q; },
      eq: (c: string, x: unknown) => filtrar(l => v(l, c) === x),
      is: (c: string, x: unknown) => filtrar(l => (v(l, c) ?? null) === x),
      not: (c: string) => filtrar(l => v(l, c) != null),
      in: (c: string, xs: unknown[]) => filtrar(l => xs.includes(v(l, c))),
      gt: (c: string, x: never) => filtrar(l => v(l, c) > x),
      gte: (c: string, x: never) => filtrar(l => v(l, c) >= x),
      lt: (c: string, x: never) => filtrar(l => v(l, c) < x),
      lte: (c: string, x: never) => filtrar(l => v(l, c) <= x),
      or: (e: string) => {
        const de = /^data_transacao\.gte\.(\S+),parcela_num\.gt\.1$/.exec(e)![1];
        return filtrar(l => (l.data_transacao as string) >= de || Number(l.parcela_num) > 1);
      },
      range: (a: number, b: number) => { faixa = [a, Math.min(b, a + 999)]; return q; },
      then: (ok: (r: unknown) => unknown) => {
        linhas.sort((a, b) => {
          for (const [c, asc] of ordens) if (v(a, c) !== v(b, c)) return (v(a, c) < v(b, c) ? -1 : 1) * (asc ? 1 : -1);
          return 0;
        });
        return Promise.resolve({ data: linhas.slice(faixa[0], faixa[1] + 1), count: linhas.length, error: null }).then(ok);
      },
    };
    return q;
  };
  return { from } as unknown as SupabaseClient;
}

const chamar = async (db: SupabaseClient, nome: string, args = {}) =>
  (await FERRAMENTAS.find(f => f.name === nome)!.executar(db, args)).replace(/\u00a0/g, ' ');

let n = 0;
const tx = (o: Linha): Linha => ({
  id: String(++n).padStart(6, '0'), parcela_num: null, parcela_total: null, criado_por: 'Ana',
  metodo_pagamento_id: 'cc', metodos_pagamento: { nome: 'Conta', tipo: 'a_vista' }, categorias: { nome: 'Mercado' }, categoria_id: 'mercado',
  data_fatura: o.data_transacao, ...o,
});
const cartao = { metodo_pagamento_id: 'visa', metodos_pagamento: { nome: 'Visa', tipo: 'cartao_credito' } };

const transacoes = [
  // 1.200 cafés de R$ 10 em novembro: passa do corte de 1000 linhas.
  ...Array.from({ length: 1200 }, (_, i) => tx({ descricao: `Café ${i}`, valor: -10, data_transacao: '2026-11-10' })),
  // Streaming no cartão: compra em um mês, fatura no seguinte.
  ...['10', '11', '12'].map((m, i) => tx({
    descricao: 'Streaming', valor: -50, data_transacao: `2026-${m}-07`, data_fatura: ['2026-11-01', '2026-12-01', '2027-01-01'][i],
    categorias: { nome: 'Assinaturas' }, categoria_id: 'assin', ...cartao,
  })),
  // Geladeira 10x de R$ 360, comprada em 12/11: todas as parcelas com a data da compra.
  ...Array.from({ length: 10 }, (_, i) => tx({
    descricao: `Geladeira (${i + 1}/10)`, valor: -360, data_transacao: '2026-11-12', parcela_num: i + 1, parcela_total: 10,
    data_fatura: i === 0 ? '2026-12-01' : `2027-${String(i).padStart(2, '0')}-01`, categorias: { nome: 'Outros' }, categoria_id: 'outros', ...cartao,
  })),
  tx({ descricao: 'Salário', valor: 5000, data_transacao: '2026-12-05', categorias: null, categoria_id: null }),
];
const db = banco({
  transacoes,
  categorias: [{ nome: 'Mercado', limite_orcamento: 1000, prioridade: 'essencial' }, { nome: 'Assinaturas', limite_orcamento: 40, prioridade: 'superfluo' }, { nome: 'Outros', limite_orcamento: null, prioridade: 'importante' }, { nome: 'Lazer', limite_orcamento: 300, prioridade: 'superfluo' }],
  metodos_pagamento: [
    { id: 'cc', nome: 'Conta', tipo: 'a_vista', saldo_banco: 3000, saldo_banco_em: '2026-12-20' },
    { id: 'visa', nome: 'Visa', tipo: 'cartao_credito', dia_fechamento: 28 },
  ],
  receitas_recorrentes: [{ valor: 5000, inicio: '2026-01-01', meses: 1200, ativo: true }],
  contas_agendadas: [{ id: 'a', valor_previsto: 1800, tipo: 'fixo', ano_inicio: 2026, mes_inicio: 1, total_parcelas: null, categoria_id: 'aluguel', ativo: true }],
});

describe('ferramentas do conector', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T15:00:00Z') }); });
  afterAll(() => { vi.useRealTimers(); });

  it('gastos_por_lugar soma tudo, sem o corte de linhas', async () => {
    const r = await chamar(db, 'gastos_por_lugar', { de: '2026-11', ate: '2026-11' });
    expect(r).toContain('R$ 12.410,00 em 1202 lançamentos e 3 lugares');
    expect(r).toContain('| Mercado | R$ 12.000,00 em 1200x');
  });
  it('gastos_por_lugar põe cada parcela no seu mês e a separa das assinaturas', async () => {
    const r = await chamar(db, 'gastos_por_lugar');
    expect(r).toContain('Geladeira (1/10) | Outros | R$ 720,00 em 2x | COMPRA PARCELADA | 2026-11 R$ 360,00; 2026-12 R$ 360,00');
    expect(r).toContain('Streaming | Assinaturas | R$ 150,00 em 3x | 2026-10 R$ 50,00');
  });
  it('gastos_por_lugar recusa período inválido', async () => {
    await expect(chamar(db, 'gastos_por_lugar', { de: '2025-01', ate: '2026-12' })).rejects.toThrow('12 meses');
    await expect(chamar(db, 'gastos_por_lugar', { de: 'novembro' })).rejects.toThrow('YYYY-MM');
  });
  it('listar_transacoes avisa quando não coube e continua com pular', async () => {
    const r = await chamar(db, 'listar_transacoes', { limite: 5000 });
    expect(r).toContain('Transações 1 a 1000 de 1214. LISTA INCOMPLETA: para continuar, chame de novo com pular: 1000.');
    const fim = await chamar(db, 'listar_transacoes', { limite: 5000, pular: 1000 });
    expect(fim).toContain('Transações 1001 a 1214 de 1214.');
    expect(fim).not.toContain('INCOMPLETA');
    expect(r).toContain('parcela 3/10 | fatura 2027-02');
  });
  it('resumo_do_mes separa fatura de orçamento', async () => {
    const [fatura, orcamento] = (await chamar(db, 'resumo_do_mes', { ano: 2026, mes: 12 })).split('ORÇAMENTO');
    expect(fatura).toContain('receitas R$ 5.000,00, despesas R$ 410,00');
    expect(orcamento).toContain('Assinaturas: R$ 50,00 de R$ 40,00 (125%), passou R$ 10,00');
    expect(orcamento).toContain('Lazer: R$ 0,00 de R$ 300,00 (0%), sobram R$ 300,00');
    expect(orcamento).toContain('Outros: R$ 360,00 (sem limite definido)');
    expect(orcamento).toMatch(/Por prioridade.*essencial R\$ 0,00; supérfluo R\$ 50,00; importante R\$ 360,00|Por prioridade.*supérfluo R\$ 50,00.*importante R\$ 360,00/);
  });
  it('proximos_meses traz salário, contas e parcelas, e avisa do cartão', async () => {
    const r = await chamar(db, 'proximos_meses');
    expect(r).toMatch(/2027-02: receita R\$ 5\.000,00, contas R\$ 1\.800,00, parcelas e faturas de cartão R\$ 360,00/);
    expect(r).toContain('ATENÇÃO: a sobra não desconta compras novas no cartão');
  });
  it('saldo_das_contas desconta o cartão não pago', async () => {
    const r = await chamar(db, 'saldo_das_contas');
    expect(r).toContain('Livre: R$ 2.180,00 (contas R$ 3.000,00 menos cartão não pago R$ 820,00)');
  });
});
