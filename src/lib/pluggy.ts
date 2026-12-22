import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { detectarNaoConta } from './contasInternas';
import { nomeParecido, normalizarTexto } from './csvImport';
import { dataFaturaDe } from './dateUtils';

const PLUGGY_BASE_URL = 'https://api.pluggy.ai';
const PLUGGY_TIMEOUT_MS = 15_000;

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PluggyPerfil = 'principal' | 'secundario';
export type PluggyAccountType = 'BANK' | 'CREDIT';

export interface PluggyItem {
  id: string;
  status: string;
  executionStatus?: string | null;
  lastUpdatedAt?: string | null;
  consentExpiresAt?: string | null;
  error?: { code?: string; message?: string } | null;
  connector?: { id?: number; name?: string } | null;
}

export interface PluggyAccount {
  id: string;
  itemId: string;
  type: string; // 'BANK' | 'CREDIT' | ...
  subtype?: string | null;
  name: string;
  marketingName?: string | null;
  number?: string | null;
  balance: number;
  currencyCode?: string | null;
  creditData?: {
    level?: string | null;
    brand?: string | null;
    balanceCloseDate?: string | null;
    balanceDueDate?: string | null;
    availableCreditLimit?: number | null;
    creditLimit?: number | null;
  } | null;
}

export interface PluggyBill {
  id: string;
  dueDate: string; // ISO string
  totalAmount?: number | null;
}

export interface PluggyTransaction {
  id: string;
  accountId: string;
  description: string;
  descriptionRaw?: string | null;
  amount: number;
  date: string; // ISO string
  type?: 'DEBIT' | 'CREDIT' | string | null;
  status?: 'PENDING' | 'POSTED' | string | null;
  category?: string | null;
  categoryId?: string | null;
  creditCardMetadata?: {
    installmentNumber?: number | null;
    totalInstallments?: number | null;
    billId?: string | null;
    purchaseDate?: string | null;
    cardNumber?: string | null;
  } | null;
}

export interface PluggyWebhookPayload {
  event: string;
  eventId?: string;
  clientId?: string;
  itemId?: string;
  accountId?: string;
  transactionIds?: string[];
  error?: { code?: string; message?: string } | null;
}

export class PluggyApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Cache em memória da apiKey (válida 2h na Pluggy; renovamos com 90 min).
// ponytail: cache por instância serverless; em cold start gera nova chave em ~150ms.
const tokenCache = new Map<string, { apiKey: string; expiraEm: number }>();

function chaveCache(clientId: string, clientSecret: string): string {
  return createHash('sha256').update(`${clientId}\0${clientSecret}`).digest('hex');
}

export function invalidarTokenPluggy(clientId: string, clientSecret: string): void {
  tokenCache.delete(chaveCache(clientId, clientSecret));
}

async function pluggyFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${PLUGGY_BASE_URL}${path}`, {
    ...init,
    cache: 'no-store',
    signal: AbortSignal.timeout(PLUGGY_TIMEOUT_MS),
  });
  if (!res.ok) {
    // Loga detalhes internamente sem vazar corpo bruto da API externa ao usuário.
    const corpo = await res.text().catch(() => '');
    console.error(`[Pluggy] ${path} retornou ${res.status}:`, corpo.slice(0, 300));
    throw new PluggyApiError(res.status, `Falha na comunicação com a Pluggy (HTTP ${res.status}).`);
  }
  return res.json() as Promise<T>;
}

/** Troca clientId + clientSecret por uma X-API-KEY temporária (2h). */
export async function autenticarPluggy(clientId: string, clientSecret: string, forcarNovo = false): Promise<string> {
  const key = chaveCache(clientId, clientSecret);
  const cached = tokenCache.get(key);
  if (!forcarNovo && cached && Date.now() < cached.expiraEm) {
    return cached.apiKey;
  }

  const data = await pluggyFetch<{ apiKey?: string }>('/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, clientSecret }),
  });

  if (!data.apiKey) {
    throw new Error('Pluggy /auth não retornou apiKey.');
  }

  tokenCache.set(key, {
    apiKey: data.apiKey,
    expiraEm: Date.now() + 90 * 60 * 1000,
  });
  return data.apiKey;
}

export async function buscarItem(apiKey: string, itemId: string): Promise<PluggyItem> {
  return pluggyFetch<PluggyItem>(`/items/${encodeURIComponent(itemId)}`, {
    headers: { 'X-API-KEY': apiKey },
  });
}

export async function listarContas(apiKey: string, itemId: string): Promise<PluggyAccount[]> {
  const data = await pluggyFetch<{ results?: PluggyAccount[] }>(
    `/accounts?itemId=${encodeURIComponent(itemId)}`,
    { headers: { 'X-API-KEY': apiKey } },
  );
  return data.results ?? [];
}

/**
 * Busca faturas do cartão para mapear billId → mês exato de vencimento.
 * O Open Finance limita a 30 consultas de fatura por mês (CPF × instituição):
 * chame só quando aparecer um billId que ainda não está no cache da conta.
 */
export async function listarFaturas(apiKey: string, accountId: string): Promise<PluggyBill[]> {
  try {
    const data = await pluggyFetch<{ results?: PluggyBill[] }>(
      `/bills?accountId=${encodeURIComponent(accountId)}`,
      { headers: { 'X-API-KEY': apiKey } },
    );
    return data.results ?? [];
  } catch {
    // Nem todo conector de cartão expõe /bills; caímos no cálculo por dia_fechamento.
    return [];
  }
}

/**
 * GET /v2/transactions (paginação por cursor). O /transactions paginado por
 * número de página deixa de existir depois de 31/12/2026.
 */
export async function listarTransacoes(
  apiKey: string,
  accountId: string,
  dateFrom: string,
): Promise<PluggyTransaction[]> {
  const todas: PluggyTransaction[] = [];
  // `next` já vem pronto como query string ("?accountId=...&after=...").
  let query: string | null = `?${new URLSearchParams({ accountId, dateFrom })}`;
  for (let pagina = 0; query && pagina < 50; pagina++) {
    const data: { results?: PluggyTransaction[]; next?: string | null } = await pluggyFetch(
      `/v2/transactions${query}`,
      { headers: { 'X-API-KEY': apiKey } },
    );
    todas.push(...(data.results ?? []));
    query = data.next || null;
  }
  return todas;
}

// ============================================================
// Regras puras de conversão, deduplicação e segurança (testáveis sem rede)
// ============================================================

/** Comparação em tempo constante (via SHA-256 para não vazar nem o tamanho). */
export function compararSegredo(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Converte o valor da Pluggy para a convenção do app:
 *   despesa < 0  |  receita > 0
 *
 * Na Pluggy:
 *   - CREDIT: vale só o sinal de `amount` — compra vem POSITIVA, pagamento/estorno
 *     NEGATIVO (invertido em relação ao app). O `type` não é confiável no cartão:
 *     a própria documentação mostra compra parcelada com type CREDIT.
 *   - BANK: `type` DEBIT/CREDIT decide; sem ele, o sinal de `amount` já é o do app.
 */
export function converterValorPluggy(
  tx: Pick<PluggyTransaction, 'amount' | 'type'>,
  accountType: PluggyAccountType,
): number {
  const abs = Math.abs(Number(tx.amount));
  if (!Number.isFinite(abs) || abs === 0) return 0;

  if (accountType === 'CREDIT') return -Number(tx.amount);
  if (tx.type === 'DEBIT') return -abs;
  if (tx.type === 'CREDIT') return abs;
  return Number(tx.amount);
}

/**
 * Extrai YYYY-MM-DD da data ISO da Pluggy no fuso de São Paulo.
 * Datas com hora `T00:00:00.000Z` são tratadas como data calendário (slice 0..10)
 * para evitar voltar um dia em UTC-3.
 */
export function extrairDataISO(iso: string): string {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}(?:$|T00:00:00(?:\.000)?Z$)/.test(iso)) {
    return iso.slice(0, 10);
  }
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  return dt.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

/**
 * Resolve data_fatura:
 *   - BANK: própria data da transação.
 *   - CREDIT: se billId existir no mapa de faturas da Pluggy, usa YYYY-MM-01 do
 *     dueDate da fatura; caso contrário, cai no cálculo por dia_fechamento do app.
 */
export function resolverDataFaturaPluggy(
  dataTransacao: string,
  accountType: PluggyAccountType,
  billId: string | null | undefined,
  billDueDates: Map<string, string>,
  metodo?: { tipo: string; dia_fechamento?: number | null } | null,
): string {
  if (accountType !== 'CREDIT') return dataTransacao;

  if (billId) {
    const dueIso = billDueDates.get(billId);
    if (dueIso && /^\d{4}-\d{2}/.test(dueIso)) {
      return `${dueIso.slice(0, 7)}-01`;
    }
  }

  return dataFaturaDe(dataTransacao, metodo);
}

/**
 * Identifica movimentações que não devem contar como gasto nem receita:
 *   - Transferências entre contas próprias (termos cadastrados + categoria Pluggy)
 *   - Pagamento de fatura (tanto na conta corrente quanto o crédito de pagamento no cartão)
 * Estornos reais de compra no cartão (ex.: "ESTORNO UBER") NÃO caem aqui.
 */
export function ehNaoContaPluggy(
  tx: Pick<PluggyTransaction, 'description' | 'category'>,
  accountType: PluggyAccountType,
  termosTransferencia: string[],
): 'transferencia' | 'fatura' | null {
  const cat = (tx.category ?? '').toLowerCase().trim();
  if (cat === 'credit card payment' || cat === 'pagamento de cartão de crédito') {
    return 'fatura';
  }
  if (cat === 'same person transfer' || cat === 'transferência mesma titularidade') {
    return 'transferencia';
  }

  const desc = tx.description ?? '';
  const base = detectarNaoConta(desc, termosTransferencia);
  if (base) return base;

  // No cartão de crédito, muitos bancos registram a quitação como "Pagamento recebido"
  // ou "Pagamento efetuado" (sem a palavra "fatura"); a XP manda "Pgto fatura".
  if (accountType === 'CREDIT') {
    const norm = normalizarTexto(desc);
    if (/^(pagamento|pagto|pgto)\.? (de )?(recebido|efetuado|em conta|cartao|fatura)/.test(norm)) {
      return 'fatura';
    }
  }

  return null;
}

export interface RegraOrdenada {
  termo: string;
  categoriaId: string;
}

/**
 * Mesma regra de matching do ImportWizard: termo com >= 3 letras, ordenado do
 * mais longo para o mais curto (ex.: "ifood mercado" vence "ifood").
 */
export function prepararRegrasCategoria(
  regras: { termo_busca?: string | null; categoria_id_sugerida?: string | null }[],
): RegraOrdenada[] {
  return regras
    .map(r => ({
      termo: normalizarTexto(r.termo_busca ?? ''),
      categoriaId: r.categoria_id_sugerida ?? '',
    }))
    .filter(r => r.termo.length >= 3 && !!r.categoriaId)
    .sort((a, b) => b.termo.length - a.termo.length);
}

export function aplicarRegraCategoria(
  descricaoNorm: string,
  regrasOrdenadas: RegraOrdenada[],
): string | null {
  for (const r of regrasOrdenadas) {
    if (descricaoNorm.includes(r.termo)) return r.categoriaId;
  }
  return null;
}

/**
 * Escolhe o menor ordinal livre (`#1`, `#2`, ...) para `hash_importacao` de um
 * lançamento novo da Pluggy. Assim duas compras idênticas no mesmo dia que cheguem
 * em sincronizações diferentes nunca colidem entre si — e continuam compatíveis
 * com deduplicação se um CSV for importado posteriormente.
 */
export function escolherHashLivre(
  fingerprint: string,
  parcelaNum: number | null,
  parcelaTotal: number | null,
  hashesExistentes: Set<string>,
): string {
  const base = (parcelaNum && parcelaTotal)
    ? `${fingerprint}|${parcelaNum}/${parcelaTotal}`
    : fingerprint;
  let ordinal = 1;
  while (hashesExistentes.has(`${base}#${ordinal}`)) {
    ordinal++;
  }
  return `${base}#${ordinal}`;
}

export interface LancamentoExistente {
  descricao: string;
  valor: number;
  data_transacao: string;
  data_fatura: string;
  parcela_num: number | null;
  parcela_total: number | null;
}

function mesIndice(iso: string): number {
  const [a, m] = iso.split('-').map(Number);
  return a * 12 + m;
}

/**
 * Procura, entre lançamentos que já estão no app, o mesmo gasto que chegou pela
 * Pluggy, e o retira do pool (1-para-1: uma segunda compra idêntica não é
 * descartada por engano).
 *   - Parcela: mesmo nº/total, mesmos centavos e fatura no mesmo mês (±1). Pega as
 *     parcelas futuras que a importação de CSV gera com a data da compra original.
 *   - À vista: mesmos centavos, até 2 dias de diferença e nome parecido.
 */
export function casarExistente<T extends LancamentoExistente>(
  pool: T[],
  alvo: {
    centavos: number;
    dataTransacao: string;
    dataFatura: string;
    descricao: string;
    descNorm: string;
    parcelaNum: number | null;
    parcelaTotal: number | null;
  },
): T | null {
  const idx = pool.findIndex(e => {
    if (Math.round(Number(e.valor) * 100) !== alvo.centavos) return false;
    if (alvo.parcelaNum && alvo.parcelaTotal) {
      return e.parcela_num === alvo.parcelaNum
        && e.parcela_total === alvo.parcelaTotal
        && Math.abs(mesIndice(e.data_fatura) - mesIndice(alvo.dataFatura)) <= 1;
    }
    if (e.parcela_num) return false;
    const diffDias = Math.abs(
      (Date.parse(e.data_transacao) - Date.parse(alvo.dataTransacao)) / 86_400_000,
    );
    if (diffDias > 2) return false;
    const en = normalizarTexto(e.descricao);
    return en === alvo.descNorm || en.includes(alvo.descNorm) || alvo.descNorm.includes(en)
      || nomeParecido(e.descricao, alvo.descricao);
  });
  if (idx === -1) return null;
  return pool.splice(idx, 1)[0];
}

/**
 * Valida o header `X-Pluggy-Signature: t=<unix>,v1=<hex>` com janela de 5 minutos
 * e comparação em tempo constante (HMAC-SHA256 sobre `${t}.${rawBody}`).
 */
export function validarAssinaturaWebhook(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
  agoraSeg = Math.floor(Date.now() / 1000),
): boolean {
  if (!signatureHeader || !secret) return false;

  const partes = signatureHeader.split(',').map(p => p.trim());
  const tPart = partes.find(p => p.startsWith('t='));
  const v1Part = partes.find(p => p.startsWith('v1='));
  if (!tPart || !v1Part) return false;

  const timestamp = tPart.slice(2);
  const recebidaHex = v1Part.slice(3);
  const tNum = Number.parseInt(timestamp, 10);
  if (!Number.isFinite(tNum) || !/^[0-9a-f]{64}$/i.test(recebidaHex)) return false;

  // Janela anti-replay de 5 minutos
  if (Math.abs(agoraSeg - tNum) > 300) return false;

  const esperadaHex = createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');

  const a = Buffer.from(esperadaHex, 'hex');
  const b = Buffer.from(recebidaHex, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
