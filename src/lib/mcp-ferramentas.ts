import type { SupabaseClient } from '@supabase/supabase-js';
import { buscarTudo } from './supabase';
import { inserirTransacao } from './chatActions';
import { nomeParecido } from './csvImport';
import { hojeISO, isoMes, parcelaAtiva, dataPlausivel } from './dateUtils';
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
    description: 'Receitas, despesas e saldo de um mês, com o gasto por categoria e o limite de orçamento de cada uma. Compras no cartão contam no mês da fatura, como no app.',
    inputSchema: { type: 'object', properties: PROPRIEDADES_MES },
    annotations: { readOnlyHint: true },
    async executar(db, args) {
      const { ano, mes } = anoMes(args);
      const { data, error } = await buscarTudo((de, ate) => db
        .from('transacoes')
        .select('id, valor, categorias(nome, limite_orcamento)')
        .gte('data_fatura', `${isoMes(ano, mes)}-01`)
        .lte('data_fatura', fimDoMes(ano, mes))
        .order('id')
        .range(de, ate));
      if (error || !data) throw new Error('Falha ao ler o banco.');

      let receitas = 0, despesas = 0;
      const porCategoria = new Map<string, { gasto: number; limite: number }>();
      for (const t of data) {
        const valor = Number(t.valor);
        if (valor >= 0) { receitas += valor; continue; }
        despesas += -valor;
        const cat = t.categorias as unknown as { nome: string; limite_orcamento: number | null } | null;
        const chave = cat?.nome ?? 'Sem categoria';
        const atual = porCategoria.get(chave) ?? { gasto: 0, limite: Number(cat?.limite_orcamento) || 0 };
        atual.gasto += -valor;
        porCategoria.set(chave, atual);
      }
      const linhas = [...porCategoria].sort((a, b) => b[1].gasto - a[1].gasto)
        .map(([nome, { gasto, limite }]) => `- ${nome}: ${brl(gasto)}${limite ? ` de ${brl(limite)} (${Math.round(gasto / limite * 100)}%)` : ''}`);
      return [
        `${isoMes(ano, mes)}: receitas ${brl(receitas)}, despesas ${brl(despesas)}, saldo ${brl(receitas - despesas)}.`,
        linhas.length ? `Despesas por categoria:\n${linhas.join('\n')}` : 'Nenhuma despesa no mês.',
      ].join('\n');
    },
  },
  {
    name: 'listar_transacoes',
    title: 'Listar transações',
    description: 'Lista transações pela data da compra, das mais novas para as mais antigas. Filtros opcionais: período, texto na descrição e categoria.',
    inputSchema: {
      type: 'object',
      properties: {
        de: { type: 'string', description: 'Data inicial, YYYY-MM-DD.' },
        ate: { type: 'string', description: 'Data final, YYYY-MM-DD.' },
        busca: { type: 'string', description: 'Trecho da descrição, ex.: "farmácia".' },
        categoria: { type: 'string', description: 'Nome da categoria.' },
        limite: { type: 'integer', description: 'Quantas trazer, até 200. Padrão: 30.' },
      },
    },
    annotations: { readOnlyHint: true },
    async executar(db, args) {
      let consulta = db
        .from('transacoes')
        .select('data_transacao, descricao, valor, criado_por, categorias(nome), metodos_pagamento(nome)')
        .order('data_transacao', { ascending: false })
        .limit(Math.min(Math.max(Number(args.limite) || 30, 1), 200));
      if (dataValida(args.de)) consulta = consulta.gte('data_transacao', args.de as string);
      if (dataValida(args.ate)) consulta = consulta.lte('data_transacao', args.ate as string);
      // % e _ são curingas do ilike; a busca é por texto literal.
      if (texto(args.busca)) consulta = consulta.ilike('descricao', `%${texto(args.busca).replace(/[%_\\]/g, '\\$&')}%`);
      if (texto(args.categoria)) {
        const categorias = await ler(db.from('categorias').select('id, nome'));
        consulta = consulta.eq('categoria_id', acharPorNome(categorias, texto(args.categoria), 'Categoria').id);
      }
      const linhas = await ler(consulta);
      if (!linhas.length) return 'Nenhuma transação encontrada.';
      return linhas.map(t => {
        const cat = (t.categorias as unknown as { nome: string } | null)?.nome ?? 'sem categoria';
        const conta = (t.metodos_pagamento as unknown as { nome: string } | null)?.nome ?? 'sem conta';
        return `${t.data_transacao} | ${t.descricao} | ${brl(Number(t.valor))} | ${cat} | ${conta} | ${t.criado_por}`;
      }).join('\n');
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
