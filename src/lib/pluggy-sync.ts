import { supabaseAdmin } from './supabase-admin';
import { getAIConfig, buildAIHeaders, limiteResposta } from './config';
import { detectarParcela, normalizarTexto } from './csvImport';
import { dataFaturaDe, hojeISO, parcelaAtiva } from './dateUtils';
import { extrairJson } from './extrair-json';
import {
  PluggyApiError,
  aplicarRegraCategoria,
  autenticarPluggy,
  buscarItem,
  casarExistente,
  converterValorPluggy,
  ehNaoContaPluggy,
  escolherHashLivre,
  extrairDataISO,
  invalidarTokenPluggy,
  listarContas,
  listarFaturas,
  listarTransacoes,
  prepararRegrasCategoria,
  resolverDataFaturaPluggy,
  type LancamentoExistente,
  type PluggyAccount,
  type PluggyAccountType,
  type PluggyPerfil,
} from './pluggy';
import { getPluggyConfig } from './pluggy-config';

export interface PluggyItemRow {
  id: string;
  pluggy_item_id: string;
  apelido: string;
  perfil: PluggyPerfil;
  status: string | null;
  ultimo_erro: string | null;
  consentimento_expira_em: string | null;
  ultima_sincronizacao: string | null;
  ativo: boolean;
}

export interface PluggyContaRow {
  id: string;
  item_id: string;
  pluggy_account_id: string;
  pluggy_type: PluggyAccountType;
  pluggy_nome: string;
  metodo_pagamento_id: string | null;
  criado_por: string;
  sincronizar_desde: string;
  cursor_data: string | null;
  faturas: Record<string, string>;
  ativo: boolean;
}

export interface ResumoContaSync {
  contaId: string;
  nome: string;
  inseridas: number;
  atualizadas: number;
  duplicadas: number;
  ignoradas: number;
  saldoAtualizado: boolean;
  erro?: string;
}

export interface ResumoSyncGeral {
  itensSincronizados: number;
  inseridas: number;
  atualizadas: number;
  duplicadas: number;
  ignoradas: number;
  contas: ResumoContaSync[];
  erros: string[];
}

// Pagina consultas do PostgREST (que corta respostas em 1.000 linhas sem avisar).
async function buscarTudoAdmin<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const PAGINA = 1000;
  const todas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1);
    if (error) throw new Error(error.message);
    todas.push(...(data ?? []));
    if (!data || data.length < PAGINA) return todas;
  }
}

function subtrairDiasISO(iso: string, dias: number): string {
  const [a, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d - dias));
  return dt.toISOString().slice(0, 10);
}

function maxDataISO(a: string, b: string): string {
  return a >= b ? a : b;
}

function minDataISO(a: string, b: string): string {
  return a <= b ? a : b;
}

// Quanto rebuscar antes do cursor. Cartão: a fatura aberta inteira (compra ainda
// PENDING muda de valor ou ganha billId quando a fatura fecha, até ~40 dias depois).
const RECUO_DIAS = { BANK: 15, CREDIT: 45 } as const;

async function comRetryAuth<T>(
  clientId: string,
  clientSecret: string,
  fn: (apiKey: string) => Promise<T>,
): Promise<T> {
  const apiKey = await autenticarPluggy(clientId, clientSecret);
  try {
    return await fn(apiKey);
  } catch (err) {
    if (err instanceof PluggyApiError && err.status === 401) {
      invalidarTokenPluggy(clientId, clientSecret);
      const novaKey = await autenticarPluggy(clientId, clientSecret, true);
      return await fn(novaKey);
    }
    throw err;
  }
}

async function sugerirCategoriasPorIA(
  descricoes: { norm: string; orig: string }[],
  categorias: { id: string; nome: string; tipo_custo: string }[],
): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  if (!descricoes.length || !categorias.length) return mapa;

  const ai = await getAIConfig();
  if (!ai.apiKey) return mapa;

  // Limite de segurança por execução (evita estourar timeout na Vercel Hobby).
  const lote = descricoes.slice(0, 40);
  const catIds = new Set(categorias.map(c => c.id));
  const listaCats = categorias.map(c => `${c.id} | ${c.nome} (${c.tipo_custo})`).join('\n');
  const listaDesc = lote.map((d, i) => `${i}: ${d.orig}`).join('\n');

  try {
    const res = await fetch(`${ai.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(ai.apiKey, ai.baseUrl),
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        model: ai.model,
        temperature: 0,
        max_tokens: limiteResposta(ai.model, 1024),
        messages: [
          {
            role: 'system',
            content: 'Classifique cada gasto na melhor categoria. Responda SOMENTE JSON: {"sugestoes":[{"i":0,"categoria_id":"uuid"}]}. Se não tiver certeza, omita o item.',
          },
          {
            role: 'user',
            content: `CATEGORIAS:\n${listaCats}\n\nGASTOS:\n${listaDesc}`,
          },
        ],
      }),
    });
    if (!res.ok) { console.error('categorizar por IA:', res.status); return mapa; }
    const json = await res.json();
    const texto = json?.choices?.[0]?.message?.content ?? '';
    const parsed = extrairJson<{ sugestoes?: { i: number; categoria_id?: string }[] }>(texto);
    if (!parsed) console.error('categorizar por IA: resposta sem JSON', json?.choices?.[0]?.finish_reason);
    for (const s of parsed?.sugestoes ?? []) {
      const item = lote[s.i];
      if (item && s.categoria_id && catIds.has(s.categoria_id)) {
        mapa.set(item.norm, s.categoria_id);
      }
    }
  } catch (e) {
    // IA é opcional: se falhar, grava com categoria_id = null.
    console.error('categorizar por IA:', e);
  }
  return mapa;
}

/**
 * Sincroniza um ou todos os itens ativos da Pluggy com o Supabase.
 * Idempotente: pode ser chamado por clique manual, cron diário ou webhook.
 */
/**
 * O pagamento que entra no cartão quita a última fatura fechada antes dele: marca essa
 * fatura como paga em Contas a Pagar (conta "fatura_cartao" do cartão). Não mexe em
 * fatura já marcada; sem conta da fatura cadastrada, não faz nada.
 */
async function marcarFaturaPaga(
  metodo: { id: string; tipo: string; dia_fechamento: number | null },
  dataPagamento: string,
  valor: number,
) {
  const { data: conta } = await supabaseAdmin.from('contas_agendadas')
    .select('id, ano_inicio, mes_inicio, total_parcelas')
    .eq('tipo', 'fatura_cartao').eq('ativo', true).eq('metodo_pagamento_id', metodo.id)
    .limit(1).maybeSingle();
  if (!conta) return;
  // data_fatura é o mês do vencimento; o mês anterior ao da fatura em que o pagamento
  // cairia é a fatura que acabou de fechar. Sem dia de fechamento, o mês do pagamento.
  const [a, m] = dataFaturaDe(dataPagamento, metodo).split('-').map(Number);
  const [ano, mes] = !metodo.dia_fechamento ? [a, m] : m === 1 ? [a - 1, 12] : [a, m - 1];
  if (!parcelaAtiva(conta, ano, mes)) return; // fatura de antes do cartão entrar no app
  const { data: pg } = await supabaseAdmin.from('pagamentos_mensais').select('id, pago')
    .eq('conta_id', conta.id).eq('ano', ano).eq('mes', mes).maybeSingle();
  if (pg?.pago) return;
  const campos = { pago: true, pago_em: `${dataPagamento}T12:00:00-03:00`, valor_pago: valor };
  await (pg
    ? supabaseAdmin.from('pagamentos_mensais').update(campos).eq('id', pg.id)
    : supabaseAdmin.from('pagamentos_mensais').insert({ conta_id: conta.id, ano, mes, ...campos }));
}

export async function sincronizarPluggy(opcoes?: {
  pluggyItemId?: string;
  itemRowId?: string;
  contaRowId?: string;
  pluggyAccountId?: string;
  perfil?: PluggyPerfil;
  usarIA?: boolean;
}): Promise<ResumoSyncGeral> {
  const resumo: ResumoSyncGeral = {
    itensSincronizados: 0,
    inseridas: 0,
    atualizadas: 0,
    duplicadas: 0,
    ignoradas: 0,
    contas: [],
    erros: [],
  };

  const usarIA = opcoes?.usarIA ?? true;
  const cfg = await getPluggyConfig();

  let qItens = supabaseAdmin.from('pluggy_itens').select('*').eq('ativo', true);
  if (opcoes?.pluggyItemId) qItens = qItens.eq('pluggy_item_id', opcoes.pluggyItemId);
  if (opcoes?.itemRowId) qItens = qItens.eq('id', opcoes.itemRowId);
  if (opcoes?.perfil) qItens = qItens.eq('perfil', opcoes.perfil);

  const { data: itensData, error: errItens } = await qItens;
  if (errItens) throw new Error(errItens.message);
  const itens = (itensData ?? []) as PluggyItemRow[];
  if (!itens.length) return resumo;

  // Carrega cadastros de apoio uma única vez (paginando regras para vencer teto de 1000).
  const [
    { data: metodosData },
    { data: categoriasData },
    regrasData,
    { data: termosData },
    { data: receitasAntigas },
  ] = await Promise.all([
    supabaseAdmin.from('metodos_pagamento').select('id, nome, tipo, dia_fechamento'),
    supabaseAdmin.from('categorias').select('id, nome, tipo_custo'),
    buscarTudoAdmin<{ termo_busca: string; categoria_id_sugerida: string }>((de, ate) =>
      supabaseAdmin
        .from('regras_categorizacao')
        .select('termo_busca, categoria_id_sugerida')
        .order('id')
        .range(de, ate),
    ),
    supabaseAdmin.from('transferencia_termos').select('termo'),
    supabaseAdmin
      .from('transacoes')
      .select('descricao, origem_receita_id')
      .not('origem_receita_id', 'is', null)
      .order('data_transacao', { ascending: false })
      .limit(1000),
  ]);

  const metodosMap = new Map(
    (metodosData ?? []).map(m => [m.id as string, m as { id: string; nome: string; tipo: string; dia_fechamento: number | null }]),
  );
  const categorias = (categoriasData ?? []) as { id: string; nome: string; tipo_custo: string }[];
  const regrasOrdenadas = prepararRegrasCategoria(regrasData);
  const termosTransferencia = (termosData ?? []).map(t => t.termo as string);
  const origensPorDesc = new Map<string, string>();
  for (const r of receitasAntigas ?? []) {
    const k = normalizarTexto(r.descricao as string);
    if (!origensPorDesc.has(k) && r.origem_receita_id) {
      origensPorDesc.set(k, r.origem_receita_id as string);
    }
  }

  const hoje = hojeISO();

  for (const item of itens) {
    const cred = cfg[item.perfil];
    if (!cred.clientId || !cred.clientSecret) {
      const msg = `Credenciais Pluggy (${item.perfil}) não configuradas para "${item.apelido}".`;
      resumo.erros.push(msg);
      continue;
    }

    try {
      const { pluggyItem, pluggyAccounts, apiKey } = await comRetryAuth(
        cred.clientId,
        cred.clientSecret,
        async (key) => {
          const [it, accs] = await Promise.all([
            buscarItem(key, item.pluggy_item_id),
            listarContas(key, item.pluggy_item_id),
          ]);
          return { pluggyItem: it, pluggyAccounts: accs, apiKey: key };
        },
      );

      const accountsById = new Map<string, PluggyAccount>(pluggyAccounts.map(a => [a.id, a]));

      // Garante que contas novas descobertas no banco apareçam no mapeamento.
      const contasNovas = pluggyAccounts
        .filter(a => a.type === 'BANK' || a.type === 'CREDIT')
        .map(a => ({
          item_id: item.id,
          pluggy_account_id: a.id,
          pluggy_type: a.type as PluggyAccountType,
          pluggy_nome: a.marketingName || a.name || a.type,
          sincronizar_desde: hoje,
        }));
      if (contasNovas.length) {
        await supabaseAdmin
          .from('pluggy_contas')
          .upsert(contasNovas, { onConflict: 'pluggy_account_id', ignoreDuplicates: true });
      }

      let qContas = supabaseAdmin
        .from('pluggy_contas')
        .select('*')
        .eq('item_id', item.id)
        .eq('ativo', true)
        .not('metodo_pagamento_id', 'is', null);
      if (opcoes?.contaRowId) qContas = qContas.eq('id', opcoes.contaRowId);
      if (opcoes?.pluggyAccountId) qContas = qContas.eq('pluggy_account_id', opcoes.pluggyAccountId);

      const { data: contasData } = await qContas;
      const contas = (contasData ?? []) as PluggyContaRow[];

      for (const conta of contas) {
        const metodoId = conta.metodo_pagamento_id!;
        const metodo = metodosMap.get(metodoId);
        if (!metodo) continue;

        const rConta: ResumoContaSync = {
          contaId: conta.id,
          nome: `${item.apelido} — ${conta.pluggy_nome}`,
          inseridas: 0,
          atualizadas: 0,
          duplicadas: 0,
          ignoradas: 0,
          saldoAtualizado: false,
        };

        try {
          // 1) Atualiza saldo real para contas bancárias (BANK)
          const accInfo = accountsById.get(conta.pluggy_account_id);
          if (accInfo && conta.pluggy_type === 'BANK' && typeof accInfo.balance === 'number') {
            await supabaseAdmin
              .from('metodos_pagamento')
              .update({ saldo_banco: accInfo.balance, saldo_banco_em: hoje })
              .eq('id', metodoId);
            rConta.saldoAtualizado = true;
          }

          // 2) Janela incremental. Sem `dateTo` para não perder lançamentos carimbados
          //    em UTC depois das 21h BRT.
          const dataInicio = conta.cursor_data
            ? maxDataISO(conta.sincronizar_desde, subtrairDiasISO(conta.cursor_data, RECUO_DIAS[conta.pluggy_type]))
            : conta.sincronizar_desde;

          const transacoes = await listarTransacoes(apiKey, conta.pluggy_account_id, dataInicio);

          // Faturas: só consulta quando surge um billId fora do cache (limite de 30/mês).
          const faturasConta: Record<string, string> = { ...(conta.faturas ?? {}) };
          const billIdNovo = conta.pluggy_type === 'CREDIT' && transacoes.some(
            tx => tx.creditCardMetadata?.billId && !faturasConta[tx.creditCardMetadata.billId],
          );
          if (billIdNovo) {
            for (const f of await listarFaturas(apiKey, conta.pluggy_account_id)) {
              if (f.id && f.dueDate) faturasConta[f.id] = extrairDataISO(f.dueDate);
            }
            await supabaseAdmin.from('pluggy_contas').update({ faturas: faturasConta }).eq('id', conta.id);
          }
          const billDueDates = new Map(Object.entries(faturasConta));

          // 3) Lançamentos já no app que podem ser o mesmo gasto (paginado).
          let menorDataRetornada = dataInicio;
          for (const tx of transacoes) {
            const dt = extrairDataISO(tx.date);
            if (dt && dt >= conta.sincronizar_desde) {
              menorDataRetornada = minDataISO(menorDataRetornada, dt);
            }
          }
          const dataMinBusca = subtrairDiasISO(menorDataRetornada, 3);

          type Existente = LancamentoExistente & {
            id: string;
            fitid: string | null;
            hash_importacao: string | null;
            origem_importacao: string | null;
          };
          const COLUNAS = 'id, fitid, hash_importacao, origem_importacao, descricao, valor, data_transacao, data_fatura, parcela_num, parcela_total';
          const [existentesJanela, parcelasExistentes] = await Promise.all([
            buscarTudoAdmin<Existente>((de, ate) =>
              supabaseAdmin
                .from('transacoes')
                .select(COLUNAS)
                .eq('metodo_pagamento_id', metodoId)
                .gte('data_transacao', dataMinBusca)
                .order('id')
                .range(de, ate),
            ),
            // Parcelas futuras do CSV guardam a data da compra original em data_transacao:
            // só aparecem buscando pelo mês da fatura.
            buscarTudoAdmin<Existente>((de, ate) =>
              supabaseAdmin
                .from('transacoes')
                .select(COLUNAS)
                .eq('metodo_pagamento_id', metodoId)
                .not('parcela_num', 'is', null)
                .gte('data_fatura', `${subtrairDiasISO(dataMinBusca, 31).slice(0, 7)}-01`)
                .order('id')
                .range(de, ate),
            ),
          ]);
          const existentes = [...new Map(
            [...existentesJanela, ...parcelasExistentes].map(e => [e.id, e]),
          ).values()];

          const porFitid = new Map(
            existentes.filter(e => e.fitid?.startsWith('pluggy:')).map(e => [e.fitid as string, e]),
          );
          const hashesExistentes = new Set(existentes.map(e => e.hash_importacao).filter(Boolean) as string[]);
          // Pool de casamento: tudo que não veio da Pluggy (manual, CSV, OFX, parcelas
          // geradas) + lançamentos da Pluggy cujo ID sumiu da resposta (ID trocado na
          // efetivação ou item reautorizado com IDs novos) — esses são religados.
          const idsRetornados = new Set(transacoes.map(tx => `pluggy:${tx.id}`));
          const pool = existentes.filter(e =>
            e.origem_importacao !== 'pluggy'
            || (e.data_transacao >= dataInicio && !idsRetornados.has(e.fitid ?? '')),
          );

          interface Candidata {
            fitid: string;
            hash: string;
            descricao: string;
            descricaoNorm: string;
            valor: number;
            dataTransacao: string;
            dataFatura: string;
            parcelaNum: number | null;
            parcelaTotal: number | null;
            grupoParcela: string | null;
            categoriaId: string | null;
            origemReceitaId: string | null;
          }

          const candidatas: Candidata[] = [];
          const semRegraUnicas = new Map<string, string>();
          let maiorDataVista = conta.cursor_data ?? '';

          for (const tx of transacoes) {
            // Data em que o banco lançou: decide corte, cursor e (sem billId) a fatura.
            const dataBanco = extrairDataISO(tx.date);
            if (!dataBanco || dataBanco < conta.sincronizar_desde) {
              rConta.ignoradas++;
              continue;
            }

            const descricaoRaw = (tx.description || tx.descriptionRaw || 'Lançamento').trim();
            let descricao = descricaoRaw;
            let parcelaNum = tx.creditCardMetadata?.installmentNumber ?? null;
            let parcelaTotal = tx.creditCardMetadata?.totalInstallments ?? null;

            const parcDesc = detectarParcela(descricaoRaw);
            if (parcDesc) {
              descricao = parcDesc.descricaoBase;
              if (!parcelaNum || !parcelaTotal) {
                parcelaNum = parcDesc.num;
                parcelaTotal = parcDesc.total;
              }
            }
            if (parcelaNum && (!parcelaTotal || parcelaTotal < 2)) {
              parcelaNum = null;
              parcelaTotal = null;
            }
            // No app todas as parcelas guardam a data da compra (Metas desloca a parcela N
            // em N-1 meses a partir dela); a Pluggy manda a 2ª em diante com a data da fatura.
            const compra = tx.creditCardMetadata?.purchaseDate;
            const dataTransacao = parcelaNum && compra ? extrairDataISO(compra) : dataBanco;

            // PENDING no cartão = compra da fatura aberta: entra já, e é atualizada quando a
            // fatura fecha (a Pluggy mantém o mesmo id). Ficam de fora o PENDING da conta
            // corrente e as parcelas futuras (a data delas varia por banco; chegam com a
            // fatura delas, com billId).
            if (tx.status === 'PENDING' && (conta.pluggy_type !== 'CREDIT' || (parcelaNum ?? 1) > 1)) {
              rConta.ignoradas++;
              continue;
            }
            if (dataBanco > maiorDataVista) maiorDataVista = dataBanco;

            const valor = converterValorPluggy(tx, conta.pluggy_type);
            if (valor === 0) {
              rConta.ignoradas++;
              continue;
            }

            const naoConta = ehNaoContaPluggy(tx, conta.pluggy_type, termosTransferencia);
            if (naoConta) {
              if (naoConta === 'fatura' && conta.pluggy_type === 'CREDIT' && valor > 0) {
                await marcarFaturaPaga(metodo, dataBanco, valor);
              }
              rConta.ignoradas++;
              continue;
            }

            const billId = tx.creditCardMetadata?.billId;
            const dataFatura = resolverDataFaturaPluggy(dataBanco, conta.pluggy_type, billId, billDueDates, metodo);
            const faturaDoBanco = !!(billId && billDueDates.has(billId));
            const fitid = `pluggy:${tx.id}`;

            // Camada 1: mesmo ID da Pluggy — atualiza se o banco mudou valor, data ou
            // (quando a fatura fechou) o mês da fatura. Sem billId, o mês fica como está
            // para não desfazer correção manual.
            if (candidatas.some(c => c.fitid === fitid)) {
              rConta.duplicadas++;
              continue;
            }
            const jaGravada = porFitid.get(fitid);
            if (jaGravada) {
              const patch: Record<string, unknown> = {};
              if (Math.round(Number(jaGravada.valor) * 100) !== Math.round(valor * 100)) patch.valor = valor;
              if (jaGravada.data_transacao !== dataTransacao) patch.data_transacao = dataTransacao;
              if (faturaDoBanco && jaGravada.data_fatura !== dataFatura) patch.data_fatura = dataFatura;
              if (Object.keys(patch).length) {
                const { error } = await supabaseAdmin.from('transacoes').update(patch).eq('id', jaGravada.id);
                if (error) throw new Error(error.message);
                rConta.atualizadas++;
              } else {
                rConta.duplicadas++;
              }
              continue;
            }

            const descNorm = normalizarTexto(descricao);
            const centavos = Math.round(valor * 100);

            // Camada 2: mesmo gasto já no app (manual, CSV/OFX, parcela gerada) ou
            // lançamento da Pluggy que trocou de ID.
            const casada = casarExistente(pool, {
              centavos, dataTransacao, dataFatura, descricao, descNorm, parcelaNum, parcelaTotal,
            });
            if (casada) {
              if (casada.origem_importacao === 'pluggy') {
                const { error } = await supabaseAdmin
                  .from('transacoes')
                  .update({
                    fitid,
                    data_transacao: dataTransacao,
                    ...(faturaDoBanco ? { data_fatura: dataFatura } : {}),
                  })
                  .eq('id', casada.id);
                if (error) throw new Error(error.message);
                rConta.atualizadas++;
              } else {
                rConta.duplicadas++;
              }
              continue;
            }

            const fingerprint = `${dataTransacao}|${centavos}|${normalizarTexto(descricaoRaw)}|${metodoId}`;
            const hash = escolherHashLivre(fingerprint, parcelaNum, parcelaTotal, hashesExistentes);

            let categoriaId: string | null = null;
            let origemReceitaId: string | null = null;
            if (valor < 0) {
              categoriaId = aplicarRegraCategoria(descNorm, regrasOrdenadas);
              if (!categoriaId && !semRegraUnicas.has(descNorm)) {
                semRegraUnicas.set(descNorm, descricao);
              }
            } else if (conta.pluggy_type === 'BANK') {
              // Origem de receita só faz sentido para entradas em conta bancária, não estorno de cartão.
              origemReceitaId = origensPorDesc.get(descNorm) ?? null;
            }

            candidatas.push({
              fitid,
              hash,
              descricao,
              descricaoNorm: descNorm,
              valor,
              dataTransacao,
              dataFatura,
              parcelaNum,
              parcelaTotal,
              grupoParcela: (parcelaNum && parcelaTotal) ? fingerprint : null,
              categoriaId,
              origemReceitaId,
            });
            hashesExistentes.add(hash);
          }

          // Sugestão de categoria por IA (opcional; desligada em webhooks para responder <10s)
          if (usarIA && semRegraUnicas.size > 0) {
            const lista = Array.from(semRegraUnicas.entries()).map(([norm, orig]) => ({ norm, orig }));
            const iaMap = await sugerirCategoriasPorIA(lista, categorias);
            for (const c of candidatas) {
              if (c.valor < 0 && !c.categoriaId) {
                c.categoriaId = iaMap.get(c.descricaoNorm) ?? null;
              }
            }
          }

          // 4) Gravação em lote (com fallback linha-a-linha em caso de corrida com webhook)
          if (candidatas.length > 0) {
            const registros = candidatas.map(c => ({
              descricao: c.descricao,
              valor: c.valor,
              data_transacao: c.dataTransacao,
              data_fatura: c.dataFatura,
              categoria_id: c.categoriaId,
              origem_receita_id: c.origemReceitaId,
              metodo_pagamento_id: metodoId,
              criado_por: conta.criado_por || 'Usuário',
              hash_importacao: c.hash,
              origem_importacao: 'pluggy',
              fitid: c.fitid,
              parcela_num: c.parcelaNum,
              parcela_total: c.parcelaTotal,
              grupo_parcela: c.grupoParcela,
            }));

            const { error: errInsert } = await supabaseAdmin.from('transacoes').insert(registros);
            if (!errInsert) {
              rConta.inseridas = registros.length;
            } else if (errInsert.code === '23505') {
              for (const reg of registros) {
                const { error: e1 } = await supabaseAdmin.from('transacoes').insert(reg);
                if (!e1) rConta.inseridas++;
                else if (e1.code === '23505') rConta.duplicadas++;
                else throw new Error(e1.message);
              }
            } else {
              throw new Error(errInsert.message);
            }

            if (rConta.inseridas > 0) {
              await supabaseAdmin.from('importacoes').insert({
                nome_arquivo: `Pluggy — ${conta.pluggy_nome}`,
                metodo_pagamento_id: metodoId,
                total_linhas: transacoes.length,
                total_inseridas: rConta.inseridas,
                total_ignoradas: rConta.duplicadas + rConta.ignoradas + rConta.atualizadas,
              });
            }
          }

          // Atualiza cursor da conta
          if (maiorDataVista && (!conta.cursor_data || maiorDataVista > conta.cursor_data)) {
            await supabaseAdmin
              .from('pluggy_contas')
              .update({ cursor_data: maiorDataVista })
              .eq('id', conta.id);
          }
        } catch (err) {
          rConta.erro = err instanceof Error ? err.message : 'Erro desconhecido na conta';
          resumo.erros.push(`${rConta.nome}: ${rConta.erro}`);
        }

        resumo.contas.push(rConta);
        resumo.inseridas += rConta.inseridas;
        resumo.atualizadas += rConta.atualizadas;
        resumo.duplicadas += rConta.duplicadas;
        resumo.ignoradas += rConta.ignoradas;
      }

      // Atualiza status do item com os dados oficiais da Pluggy. "Última sincronização"
      // só avança quando todas as contas passaram.
      const erroConta = resumo.contas.find(c => c.erro && contas.some(ct => ct.id === c.contaId));
      await supabaseAdmin
        .from('pluggy_itens')
        .update({
          status: pluggyItem.status || 'UPDATED',
          ultimo_erro: pluggyItem.error?.message || (erroConta ? `${erroConta.nome}: ${erroConta.erro}` : null),
          consentimento_expira_em: pluggyItem.consentExpiresAt || null,
          ...(erroConta ? {} : { ultima_sincronizacao: new Date().toISOString() }),
        })
        .eq('id', item.id);

      resumo.itensSincronizados++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido';
      resumo.erros.push(`${item.apelido}: ${msg}`);
      await supabaseAdmin
        .from('pluggy_itens')
        .update({ ultimo_erro: msg.slice(0, 500) })
        .eq('id', item.id);
    }
  }

  return resumo;
}
