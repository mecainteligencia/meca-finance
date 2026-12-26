import type { SupabaseClient } from '@supabase/supabase-js';
import { buscarTudo } from './supabase';
import { inserirTransacao } from './chatActions';
import { nomeParecido } from './csvImport';
import { hojeISO, isoMes, parcelaAtiva, dataPlausivel, mesCompetencia } from './dateUtils';
import { buscarSaldosContas, buscarCartaoNaoPago } from './saldo-contas';
import { carregarProjecao } from './carregar-projecao';
import { montarProjecao, somarMeses } from './projecao';
import { normalizar as chaveLugar } from './recorrentes';
import type { MetodoPagamento } from '@/types';

// Ferramentas que o Claude, o ChatGPT ou outra IA usam pelo conector (/api/mcp).
// Rodam com o token de quem autorizou o conector: o RLS do banco vale como no app.

type Args = Record<string, unknown>;
type Ferramenta = {
  name: string;
  title: string;
  description: string;
  inputSchema: object;
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean };
  executar: (db: SupabaseClient, args: Args) => Promise<string>;
};

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const dataValida = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Erro que vira resposta para a IA (isError), com o que ela precisa para corrigir o pedido. */
export class ErroFerramenta extends Error {}

/** Acha um cadastro pelo nome: igual primeiro, depois "contém" se só um servir. */
function acharPorNome<T extends { nome: string }>(lista: T[], nome: string, oQue: string): T {
  const n = normalizar(nome);
  const achado = lista.find(i => normalizar(i.nome) === n)
    ?? (() => { const p = lista.filter(i => normalizar(i.nome).includes(n)); return p.length === 1 ? p[0] : undefined; })();
  if (!achado) throw new ErroFerramenta(`${oQue} "${nome}" não encontrada. Opções: ${lista.map(i => i.nome).join(', ')}.`);
  return achado;
}

/** Ano e mês pedidos, ou o mês de hoje. */
function anoMes(args: Args): { ano: number; mes: number } {
  const [anoHoje, mesHoje] = hojeISO().split('-').map(Number);
  const ano = Number(args.ano) || anoHoje;
  const mes = Number(args.mes) || mesHoje;
  if (mes < 1 || mes > 12) throw new ErroFerramenta('mes deve ser de 1 a 12.');
  return { ano, mes };
}

const fimDoMes = (ano: number, mes: number) => `${isoMes(ano, mes)}-${String(new Date(ano, mes, 0).getDate()).padStart(2, '0')}`;

async function membros(db: SupabaseClient): Promise<string[]> {
  const { data } = await db.from('configuracoes').select('valor').eq('chave', 'membros').maybeSingle();
  const lista = String(data?.valor ?? '').split(',').map(s => s.trim()).filter(Boolean);
  return lista.length ? lista : ['Pessoa 1', 'Pessoa 2']; // o mesmo padrão do app (lib/membros.ts)
}

async function ler<T>(consulta: PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const { data, error } = await consulta;
  if (error) throw new Error('Falha ao ler o banco.');
  return data ?? [];
}

/** Linhas por resposta de listar_transacoes: mais que isso não cabe na conversa da IA. O resto vem com `pular`. */
const LINHAS_MAX = 1000;
const LUGARES_MAX = 300;

export interface Gasto {
  descricao: string;
  valor: number;
  data_transacao: string;
  parcela_num: number | null;
  parcela_total: number | null;
  categorias: { nome: string } | null;
}

/** Despesas pelo mês da compra (YYYY-MM), cada parcela no seu mês: a conta da tela Orçamento. */
async function gastosPorMesDaCompra(db: SupabaseClient, de: string, ate: string): Promise<(Gasto & { mes: string })[]> {
  const [a, m] = ate.split('-').map(Number);
  const { data, error } = await buscarTudo<Gasto>((ini, fim) => db
    .from('transacoes')
    .select('descricao, valor, data_transacao, parcela_num, parcela_total, categorias(nome)')
    .lt('valor', 0)
    // Todas as parcelas têm a data da compra: as de compras antigas podem cair no período.
    .or(`data_transacao.gte.${de}-01,parcela_num.gt.1`)
    .lte('data_transacao', fimDoMes(a, m))
    .order('id')
    .range(ini, fim) as unknown as PromiseLike<{ data: Gasto[] | null; error: unknown }>);
  if (error || !data) throw new Error('Falha ao ler o banco.');
  return data.map(t => ({ ...t, mes: mesCompetencia(t.data_transacao, t.parcela_num) })).filter(t => t.mes >= de && t.mes <= ate);
}

/** Junta os gastos do mesmo lugar (descrição sem números nem acentos), do maior total ao menor. */
export function agruparPorLugar(gastos: (Gasto & { mes: string })[]) {
  const grupos = new Map<string, { nome: string; categoria: string; total: number; vezes: number; parcelado: boolean; meses: Map<string, number> }>();
  for (const t of gastos) {
    const parcelado = (t.parcela_total ?? 1) > 1;
    // Compra parcelada separada: repete todo mês, mas não é assinatura.
    const chave = `${chaveLugar(t.descricao) || t.descricao}|${parcelado}`;
    const g = grupos.get(chave)
      ?? { nome: t.descricao, categoria: t.categorias?.nome ?? 'Sem categoria', total: 0, vezes: 0, parcelado, meses: new Map<string, number>() };
    const v = -Number(t.valor);
    g.total += v;
    g.vezes++;
    g.meses.set(t.mes, (g.meses.get(t.mes) ?? 0) + v);
    grupos.set(chave, g);
  }
  return [...grupos.values()].sort((a, b) => b.total - a.total);
}

/** Marca dos lançamentos feitos pelo conector: o banco só deixa ele desfazer estes. */
const ORIGEM = 'conector';
/** Acima disso, só pelo app: um valor desses vindo de leitura errada da IA faria estrago. */
const VALOR_MAXIMO = 50_000;

const PROPRIEDADES_MES = {
  ano: { type: 'integer', description: 'Ano, ex.: 2026. Padrão: o atual.' },
  mes: { type: 'integer', description: 'Mês de 1 a 12. Padrão: o atual.' },
};

export const FERRAMENTAS: Ferramenta[] = [
  {
    name: 'listar_cadastros',
    title: 'Contas, categorias e membros',
    description: 'Lista as contas e cartões, as categorias de gasto, as origens de receita e os membros da família. Use antes de lançar uma transação para escolher nomes que existem.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    async executar(db) {
      const [contas, categorias, origens, quem] = await Promise.all([
        ler(db.from('metodos_pagamento').select('nome, tipo').order('nome')),
        ler(db.from('categorias').select('nome').order('nome')),
        ler(db.from('origens_receita').select('nome').order('nome')),
        membros(db),
      ]);
      return [
        `Contas: ${contas.map(c => `${c.nome} (${c.tipo === 'cartao_credito' ? 'cartão de crédito' : 'conta'})`).join(', ') || 'nenhuma'}`,
        `Categorias: ${categorias.map(c => c.nome).join(', ') || 'nenhuma'}`,
        `Origens de receita: ${origens.map(o => o.nome).join(', ') || 'nenhuma'}`,
        `Membros: ${quem.join(', ')}`,
      ].join('\n');
    },
  },
  {
    name: 'resumo_do_mes',
    title: 'Resumo do mês',
    description: 'Um mês visto de dois jeitos. (1) Pelo mês da FATURA: receitas, despesas e saldo, o que sai da conta. (2) ORÇAMENTO pelo mês da COMPRA: gasto e limite por categoria, como na tela Orçamento, e o total por prioridade (essencial, importante, supérfluo). Para "quanto gastei" e orçamento use o 2; não misture os dois. Para meses futuros use proximos_meses.',
    inputSchema: { type: 'object', properties: PROPRIEDADES_MES },
    annotations: { readOnlyHint: true },
    async executar(db, args) {
      const { ano, mes } = anoMes(args);
      const ym = isoMes(ano, mes);
      const [{ data, error }, categorias, gastos] = await Promise.all([
        buscarTudo((de, ate) => db
          .from('transacoes')
          .select('id, valor, categorias(nome)')
          .gte('data_fatura', `${ym}-01`)
          .lte('data_fatura', fimDoMes(ano, mes))
          .order('id')
          .range(de, ate)),
        ler(db.from('categorias').select('nome, limite_orcamento, prioridade')),
        gastosPorMesDaCompra(db, ym, ym),
      ]);
      if (error || !data) throw new Error('Falha ao ler o banco.');

      let receitas = 0, despesas = 0;
      const porFatura = new Map<string, number>();
      for (const t of data) {
        const valor = Number(t.valor);
        if (valor >= 0) { receitas += valor; continue; }
        despesas += -valor;
        const nome = (t.categorias as unknown as { nome: string } | null)?.nome ?? 'Sem categoria';
        porFatura.set(nome, (porFatura.get(nome) ?? 0) - valor);
      }
      // Categoria com limite entra mesmo sem gasto: é folga no orçamento.
      const limites = new Map(categorias.map(c => [c.nome, Number(c.limite_orcamento) || 0]));
      const porCompra = new Map([...limites].filter(([, l]) => l > 0).map(([nome]) => [nome, 0]));
      for (const t of gastos) {
        const nome = t.categorias?.nome ?? 'Sem categoria';
        porCompra.set(nome, (porCompra.get(nome) ?? 0) - Number(t.valor));
      }
      const linhas = (m: Map<string, number>, extra: (nome: string, v: number) => string = () => '') =>
        [...m].sort((a, b) => b[1] - a[1]).map(([nome, v]) => `- ${nome}: ${brl(v)}${extra(nome, v)}`).join('\n') || 'nenhuma despesa';
      const totalCompra = [...porCompra.values()].reduce((a, v) => a + v, 0);
      const prioridades = new Map(categorias.map(c => [c.nome, c.prioridade as string]));
      const porPrioridade = new Map<string, number>();
      for (const [nome, v] of porCompra) {
        const p = prioridades.get(nome) ?? 'sem categoria';
        porPrioridade.set(p, (porPrioridade.get(p) ?? 0) + v);
      }
      return [
        `${ym}, PELO MÊS DA FATURA: receitas ${brl(receitas)}, despesas ${brl(despesas)}, saldo ${brl(receitas - despesas)}.`,
        linhas(porFatura),
        `\n${ym}, ORÇAMENTO, PELO MÊS DA COMPRA: gasto total ${brl(totalCompra)}.`,
        linhas(porCompra, (nome, v) => {
          const l = limites.get(nome);
          return l ? ` de ${brl(l)} (${Math.round(v / l * 100)}%), ${v <= l ? `sobram ${brl(l - v)}` : `passou ${brl(v - l)}`}` : ' (sem limite definido)';
        }),
        `Por prioridade da categoria no app: ${[...porPrioridade].map(([p, v]) => `${p === 'superfluo' ? 'supérfluo' : p} ${brl(v)}`).join('; ') || 'nenhuma despesa'}.`,
      ].join('\n');
    },
  },
  {
    name: 'listar_transacoes',
    title: 'Listar transações',
    description: 'Lista transações pela data da compra, das mais novas para as mais antigas, com quantas existem ao todo no filtro. Compra parcelada aparece uma vez por parcela, todas com a data da compra; a fatura de cada uma vem na linha. Para somar gastos, use gastos_por_lugar ou resumo_do_mes em vez de somar as linhas.',
    inputSchema: {
      type: 'object',
      properties: {
        de: { type: 'string', description: 'Data inicial, YYYY-MM-DD.' },
        ate: { type: 'string', description: 'Data final, YYYY-MM-DD.' },
        busca: { type: 'string', description: 'Trecho da descrição, ex.: "farmácia".' },
        categoria: { type: 'string', description: 'Nome da categoria.' },
        limite: { type: 'integer', description: `Quantas trazer, até ${LINHAS_MAX}. Padrão: 30.` },
        pular: { type: 'integer', description: 'Quantas pular, para continuar uma lista que não coube. Padrão: 0.' },
      },
    },
    annotations: { readOnlyHint: true },
    async executar(db, args) {
      const limite = Math.min(Math.max(Math.trunc(Number(args.limite)) || 30, 1), LINHAS_MAX);
      const pular = Math.max(Math.trunc(Number(args.pular)) || 0, 0);
      let consulta = db
        .from('transacoes')
        .select('data_transacao, data_fatura, descricao, valor, parcela_num, parcela_total, criado_por, categorias(nome), metodos_pagamento(nome)', { count: 'exact' })
        .order('data_transacao', { ascending: false })
        .order('id');
      if (dataValida(args.de)) consulta = consulta.gte('data_transacao', args.de as string);
      if (dataValida(args.ate)) consulta = consulta.lte('data_transacao', args.ate as string);
      // % e _ são curingas do ilike; a busca é por texto literal.
      if (texto(args.busca)) consulta = consulta.ilike('descricao', `%${texto(args.busca).replace(/[%_\\]/g, '\\$&')}%`);
      if (texto(args.categoria)) {
        const categorias = await ler(db.from('categorias').select('id, nome'));
        consulta = consulta.eq('categoria_id', acharPorNome(categorias, texto(args.categoria), 'Categoria').id);
      }
      const { data, error, count } = await consulta.range(pular, pular + limite - 1);
      // PGRST103: pulou além do fim da lista.
      if (error && error.code !== 'PGRST103') throw new Error('Falha ao ler o banco.');
      const linhas = data ?? [];
      if (!linhas.length && pular) return 'Não há mais transações: a lista já terminou.';
      if (!linhas.length) return 'Nenhuma transação encontrada.';
      const total = count ?? linhas.length;
      const ultima = pular + linhas.length;
      const aviso = ultima < total ? ` LISTA INCOMPLETA: para continuar, chame de novo com pular: ${ultima}.` : '';
      return [`Transações ${pular + 1} a ${ultima} de ${total}.${aviso}`, ...linhas.map(t => {
        const cat = (t.categorias as unknown as { nome: string } | null)?.nome ?? 'sem categoria';
        const conta = (t.metodos_pagamento as unknown as { nome: string } | null)?.nome ?? 'sem conta';
        const parcela = t.parcela_total && t.parcela_total > 1 ? ` | parcela ${t.parcela_num}/${t.parcela_total}` : '';
        const fatura = t.data_fatura && t.data_fatura !== t.data_transacao ? ` | fatura ${t.data_fatura.slice(0, 7)}` : '';
        return `${t.data_transacao} | ${t.descricao} | ${brl(Number(t.valor))} | ${cat} | ${conta} | ${t.criado_por}${parcela}${fatura}`;
      })].join('\n');
    },
  },
  {
    name: 'contas_a_pagar',
    title: 'Contas a pagar',
    description: 'Contas fixas do mês (aluguel, luz, faturas...) com o dia de vencimento, separando as pendentes das já pagas.',
    inputSchema: { type: 'object', properties: PROPRIEDADES_MES },
    annotations: { readOnlyHint: true },
    async executar(db, args) {
      const { ano, mes } = anoMes(args);
      const [contas, pagamentos] = await Promise.all([
        ler(db.from('contas_agendadas')
          .select('id, nome, valor_previsto, dia_vencimento, total_parcelas, mes_inicio, ano_inicio')
          .eq('ativo', true).order('dia_vencimento')),
        ler(db.from('pagamentos_mensais').select('conta_id, valor_pago').eq('ano', ano).eq('mes', mes).eq('pago', true)),
      ]);
      const pagas = new Map(pagamentos.map(p => [p.conta_id, p.valor_pago]));
      const doMes = contas.filter(c => parcelaAtiva(c, ano, mes));
      const linha = (c: (typeof doMes)[number], valor: number | null) =>
        `- dia ${c.dia_vencimento}: ${c.nome}${valor ? ` (${brl(Number(valor))})` : ''}`;
      const pendentes = doMes.filter(c => !pagas.has(c.id)).map(c => linha(c, c.valor_previsto));
      const feitas = doMes.filter(c => pagas.has(c.id)).map(c => linha(c, pagas.get(c.id) ?? c.valor_previsto));
      return [
        `${isoMes(ano, mes)}, pendentes:\n${pendentes.join('\n') || 'nenhuma'}`,
        `Pagas:\n${feitas.join('\n') || 'nenhuma'}`,
      ].join('\n');
    },
  },
  {
    name: 'gastos_por_lugar',
    title: 'Gastos por lugar',
    description: 'Soma todos os gastos de um período por lugar (descrição), pelo mês da compra, com quantas vezes e quanto em cada mês. Lê todos os lançamentos, sem limite. Use para achar assinaturas, gastos repetidos e pequenos gastos que somam muito. Parcelas vêm marcadas: não são assinatura.',
    inputSchema: {
      type: 'object',
      properties: {
        de: { type: 'string', description: 'Primeiro mês, YYYY-MM. Padrão: 2 meses antes do último.' },
        ate: { type: 'string', description: 'Último mês, YYYY-MM. Padrão: o atual. Até 12 meses por vez.' },
      },
    },
    annotations: { readOnlyHint: true },
    async executar(db, args) {
      const mesValido = (v: unknown) => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
      for (const k of ['de', 'ate']) if (args[k] !== undefined && !mesValido(args[k])) throw new ErroFerramenta(`${k} deve ser YYYY-MM, ex.: 2026-12.`);
      const recuar = (ym: string, n: number) => {
        const r = somarMeses(Number(ym.slice(0, 4)), Number(ym.slice(5)), -n);
        return isoMes(r.ano, r.mes);
      };
      const ate = (args.ate as string) ?? hojeISO().slice(0, 7);
      const de = (args.de as string) ?? recuar(ate, 2);
      if (de > ate) throw new ErroFerramenta('de precisa ser antes de ate.');
      if (de < recuar(ate, 11)) throw new ErroFerramenta('Peça até 12 meses por vez.');

      const gastos = await gastosPorMesDaCompra(db, de, ate);
      if (!gastos.length) return `Nenhum gasto de ${de} a ${ate}.`;
      const lugares = agruparPorLugar(gastos);
      const soma = (l: { total: number }[]) => l.reduce((s, g) => s + g.total, 0);
      const resto = lugares.slice(LUGARES_MAX);
      return [
        `Gastos de ${de} a ${ate}, pelo mês da compra: ${brl(soma(lugares))} em ${gastos.length} lançamentos e ${lugares.length} lugares.${ate === hojeISO().slice(0, 7) ? ' O mês atual ainda não terminou.' : ''}`,
        ...lugares.slice(0, LUGARES_MAX).map(g =>
          `- ${g.nome} | ${g.categoria} | ${brl(g.total)} em ${g.vezes}x${g.parcelado ? ' | COMPRA PARCELADA' : ''} | ${[...g.meses].sort(([a], [b]) => a.localeCompare(b)).map(([m, v]) => `${m} ${brl(v)}`).join('; ')}`),
        ...(resto.length ? [`- Outros ${resto.length} lugares menores, somados: ${brl(soma(resto))}`] : []),
      ].join('\n');
    },
  },
  {
    name: 'saldo_das_contas',
    title: 'Saldo e dinheiro livre',
    description: 'Saldo de hoje em cada conta, o que falta pagar do cartão e o Livre (contas menos cartão não pago), como na tela inicial. O Livre não desconta as contas a pagar do mês: veja contas_a_pagar.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    async executar(db) {
      const [saldos, cartoes] = await Promise.all([buscarSaldosContas(db), buscarCartaoNaoPago(db)]);
      if (!saldos.length) throw new ErroFerramenta('Nenhuma conta para mostrar o saldo. Cadastre as contas no app.');
      const contas = saldos.reduce((s, c) => s + c.hoje, 0);
      const cartao = cartoes.reduce((s, c) => s + c.valor, 0);
      return [
        `Livre: ${brl(contas - cartao)} (contas ${brl(contas)} menos cartão não pago ${brl(cartao)}).`,
        ...saldos.map(c => `- ${c.nome}: ${c.saldoBancoEm ? `${brl(c.hoje)} (saldo do banco em ${c.saldoBancoEm})` : 'saldo não informado, contado como zero'}`),
        ...cartoes.map(c => `- Cartão ${c.nome}, não pago: ${brl(c.valor)}`),
      ].join('\n');
    },
  },
  {
    name: 'proximos_meses',
    title: 'Previsão dos próximos meses',
    description: 'Previsão do mês atual e dos 5 seguintes, como na aba Projeção: receita prevista, contas fixas, parcelas de cartão já lançadas, gastos do dia a dia (média) e sobra. Use para achar o mês mais apertado e para avaliar uma compra parcelada.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    async executar(db) {
      const { dados, media, mesesBase, falhou } = await carregarProjecao(db);
      if (falhou) throw new Error('Falha ao ler o banco.');
      // A aba Projeção só tem o cartão já lançado. Sem esta média, a sobra dos meses seguintes
      // pareceria livre para quem faz o mercado e o dia a dia no cartão.
      const ini = somarMeses(dados.ano, dados.mes, -3);
      const { data: cartao, error } = await buscarTudo<{ valor: number }>((de, ate) => db
        .from('transacoes')
        .select('id, valor, parcela_num, metodos_pagamento!inner(tipo)')
        .eq('metodos_pagamento.tipo', 'cartao_credito')
        .is('parcela_num', null)
        .lt('valor', 0)
        .gte('data_fatura', `${isoMes(ini.ano, ini.mes)}-01`)
        .lt('data_fatura', `${isoMes(dados.ano, dados.mes)}-01`)
        .order('id')
        .range(de, ate));
      if (error || !cartao) throw new Error('Falha ao ler o banco.');
      const mediaCartao = mesesBase ? cartao.reduce((t, c) => t - Number(c.valor), 0) / mesesBase : 0;
      return [
        `Previsão, não valor certo. Gastos do dia a dia: média de ${mesesBase} ${mesesBase === 1 ? 'mês fechado' : 'meses fechados'}${mesesBase < 3 ? ' (pouco histórico: avise que a previsão é fraca)' : ''}.`,
        ...(mediaCartao ? [`ATENÇÃO: a sobra não desconta compras novas no cartão. Em média são ${brl(mediaCartao)} por fatura, fora as parceladas. Desconte isso da sobra dos meses seguintes; a fatura do mês que vem já pode ter uma parte lançada.`] : []),
        ...montarProjecao({ ...dados, gastoVariavel: media }).map(m =>
          `- ${isoMes(m.ano, m.mes)}: receita ${brl(m.receitaPrevista)}${m.receitaEstimada ? ' (pela média)' : ''}, contas ${brl(m.contasFixas)}, parcelas e faturas de cartão ${brl(m.parcelasCartao)}, dia a dia ${brl(m.gastoVariavel)}, sobra ${brl(m.sobra)}`),
      ].join('\n');
    },
  },
  {
    name: 'lancar_transacao',
    title: 'Lançar transação',
    description: 'Registra um gasto ou uma receita. Use os nomes de conta, categoria e membro que listar_cadastros mostra. Compra parcelada só em cartão de crédito.',
    inputSchema: {
      type: 'object',
      properties: {
        descricao: { type: 'string', description: 'Ex.: "Farmácia São João".' },
        valor: { type: 'number', description: 'Valor total em reais, positivo. Ex.: 45.9' },
        tipo: { type: 'string', enum: ['despesa', 'receita'], description: 'Padrão: despesa.' },
        conta: { type: 'string', description: 'Conta ou cartão, ex.: "Nubank".' },
        categoria: { type: 'string', description: 'Categoria do gasto. Obrigatória em despesa.' },
        origem: { type: 'string', description: 'Origem da receita, ex.: "Salário". Só em receita.' },
        data: { type: 'string', description: 'Data da compra, YYYY-MM-DD. Padrão: hoje.' },
        parcelas: { type: 'integer', description: 'Número de parcelas no cartão. Padrão: 1.' },
        quem: { type: 'string', description: 'Membro da família que fez o lançamento.' },
        repetido_confirmado: { type: 'boolean', description: 'Só true se a pessoa confirmou que é um gasto novo, depois de a ferramenta avisar que já existe um igual.' },
      },
      required: ['descricao', 'valor', 'conta'],
    },
    annotations: { readOnlyHint: false },
    async executar(db, args) {
      const tipo = args.tipo === 'receita' ? 'receita' : 'despesa';
      const descricao = texto(args.descricao);
      const valor = Math.abs(Number(args.valor));
      if (!descricao) throw new ErroFerramenta('Informe a descricao.');
      if (!Number.isFinite(valor) || !valor) throw new ErroFerramenta('Informe um valor maior que zero.');
      if (valor > VALOR_MAXIMO) throw new ErroFerramenta(`Valores acima de ${brl(VALOR_MAXIMO)} só podem ser lançados pelo app. Confirme o valor com a pessoa.`);
      if (args.data !== undefined && !dataPlausivel(args.data)) {
        throw new ErroFerramenta('A data precisa ser YYYY-MM-DD, existir no calendário e estar entre 400 dias atrás e 31 dias à frente. Confirme a data com a pessoa.');
      }

      const [metodos, categorias, origens, quemLista] = await Promise.all([
        ler(db.from('metodos_pagamento').select('*')) as Promise<MetodoPagamento[]>,
        ler(db.from('categorias').select('id, nome')),
        ler(db.from('origens_receita').select('id, nome')),
        membros(db),
      ]);
      const conta = acharPorNome(metodos, texto(args.conta), 'Conta');
      let categoria_id: string | null = null;
      if (tipo === 'despesa') {
        if (!texto(args.categoria)) throw new ErroFerramenta(`Informe a categoria. Opções: ${categorias.map(c => c.nome).join(', ')}.`);
        categoria_id = acharPorNome(categorias, texto(args.categoria), 'Categoria').id;
      }
      const origem_receita_id = tipo === 'receita' && texto(args.origem)
        ? acharPorNome(origens, texto(args.origem), 'Origem de receita').id
        : null;

      // Com mais de um membro, a IA pergunta quem foi em vez de adivinhar.
      let quem = quemLista.length === 1 ? quemLista[0] : null;
      if (texto(args.quem)) quem = acharPorNome(quemLista.map(nome => ({ nome })), texto(args.quem), 'Membro').nome;
      if (!quem) throw new ErroFerramenta(`Informe quem fez o lançamento. Opções: ${quemLista.join(', ')}.`);

      const data = dataPlausivel(args.data) ? args.data : hojeISO();
      const parcelas = Math.max(1, Math.min(Number(args.parcelas) || 1, 60));
      if (parcelas > 1 && conta.tipo !== 'cartao_credito') throw new ErroFerramenta('Parcelamento só em cartão de crédito.');

      // A mesma compra contada duas vezes é o erro mais comum de quem lança por conversa:
      // mesmo valor, data próxima e nome parecido pede a confirmação da pessoa.
      if (args.repetido_confirmado !== true) {
        const [a, m, d] = data.split('-').map(Number);
        const dia = (n: number) => new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
        const alvo = tipo === 'despesa' ? -valor : valor;
        const parecidas = await ler(db.from('transacoes').select('descricao, valor, data_transacao, parcela_total')
          .gte('data_transacao', dia(-3)).lte('data_transacao', dia(3)));
        const igual = parecidas.find(t =>
          // Parcelado grava o valor da parcela: compara com o total também, com a sobra de
          // centavos que o arredondamento de cada parcela deixa.
          [Number(t.valor), Number(t.valor) * (t.parcela_total || 1)].some(v => Math.abs(v - alvo) <= 0.01 * (t.parcela_total || 1))
          && nomeParecido(t.descricao, descricao));
        if (igual) {
          throw new ErroFerramenta(`Já existe "${igual.descricao}" de ${brl(Math.abs(Number(igual.valor)))} em ${igual.data_transacao}. Pergunte à pessoa se é outro gasto; se for, chame de novo com repetido_confirmado: true.`);
        }
      }

      const r = await inserirTransacao({
        tipo, descricao, valor, data, categoria_id, origem_receita_id,
        metodo_pagamento_id: conta.id, criado_por: quem, parcelas, camposFaltando: [],
      }, metodos, db, ORIGEM);
      if (!r.ok) throw new Error(r.erro);

      return `Lançado: ${tipo} "${descricao}", ${brl(valor)}${parcelas > 1 ? ` em ${parcelas}x` : ''}, ${conta.nome}, ${data}, por ${quem}. Se estiver errado, use desfazer_ultimo_lancamento.`;
    },
  },
  {
    name: 'desfazer_ultimo_lancamento',
    title: 'Desfazer o último lançamento',
    description: 'Apaga o último lançamento feito por este conector nas últimas 24 horas (todas as parcelas, se for parcelado). Só use quando a pessoa pedir para desfazer ou corrigir.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: false, destructiveHint: true },
    async executar(db) {
      const desde = new Date(Date.now() - 864e5).toISOString();
      const [ultimo] = await ler(db.from('transacoes').select('id, descricao, valor, data_transacao, grupo_parcela')
        .eq('origem_importacao', ORIGEM).gte('created_at', desde)
        .order('created_at', { ascending: false }).limit(1));
      if (!ultimo) return 'Não há lançamento deste conector nas últimas 24 horas para desfazer.';
      const consulta = db.from('transacoes').delete().eq('origem_importacao', ORIGEM);
      const { error } = await (ultimo.grupo_parcela
        ? consulta.eq('grupo_parcela', ultimo.grupo_parcela)
        : consulta.eq('id', ultimo.id));
      if (error) throw new Error('Falha ao apagar.');
      return `Desfeito: "${ultimo.descricao}", ${brl(Math.abs(Number(ultimo.valor)))}, ${ultimo.data_transacao}.`;
    },
  },
];
