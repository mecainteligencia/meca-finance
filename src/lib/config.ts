import { supabaseAdmin } from './supabase-admin';

export interface GeneralConfig {
  nomeSistema: string;
  nomePessoa1: string;
  nomePessoa2: string;
  iconeAppBase64: string;
  /** Data do último upload do logo, em ms. Vira o `?v=` que fura o cache de favicon. */
  iconeVersao: string;
}

/** Config de personalização (nome do sistema, nomes exibidos, logo). Usada para montar prompts de IA e a tela de login antes do usuário estar autenticado. */
export async function getGeneralConfig(): Promise<GeneralConfig> {
  const { data } = await supabaseAdmin
    .from('configuracoes')
    .select('chave, valor, updated_at')
    .in('chave', ['nome_sistema', 'nome_pessoa_1', 'nome_pessoa_2', 'icone_app_base64']);

  const map: Record<string, string> = {};
  let iconeAtualizadoEm = '';
  for (const row of data ?? []) {
    if (row.valor) map[row.chave] = row.valor;
    if (row.chave === 'icone_app_base64') iconeAtualizadoEm = row.updated_at ?? '';
  }

  return {
    nomeSistema: map['nome_sistema'] ?? 'Financeiro',
    nomePessoa1: map['nome_pessoa_1'] ?? 'Pessoa 1',
    nomePessoa2: map['nome_pessoa_2'] ?? 'Pessoa 2',
    iconeAppBase64: map['icone_app_base64'] ?? '',
    iconeVersao: iconeAtualizadoEm ? String(Date.parse(iconeAtualizadoEm)) : '',
  };
}

export interface AIConfig {
  apiKey: string;
  baseUrl: string;
  model: string;       // texto: chat, sugestões, classificação
  modelVisao: string;  // visão: leitura de fotos/comprovantes/cupons
}

/** Monta os headers corretos dependendo do provedor */
export function buildAIHeaders(apiKey: string, baseUrl: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`,
  };

  if (baseUrl.includes('generativelanguage.googleapis.com')) {
    // Google AI Studio aceita tanto Authorization: Bearer quanto x-goog-api-key
    headers['x-goog-api-key'] = apiKey;
  } else if (baseUrl.includes('openrouter.ai')) {
    // Só identifica o app no dashboard do OpenRouter — não é enviado ao usuário.
    headers['X-Title'] = 'App Financeiro Familiar';
  }

  return headers;
}

/**
 * Retorna a config de IA.
 * Prioridade: variáveis de ambiente servidor (nunca expostas ao browser) > banco de dados.
 * Isso impede que a chave seja lida diretamente pelo Supabase público.
 */
export async function getAIConfig(): Promise<AIConfig> {
  // Variáveis de ambiente servidor têm prioridade absoluta
  if (process.env.AI_API_KEY) {
    const model = process.env.AI_MODEL ?? 'meta-llama/llama-3.3-70b-instruct:free';
    return {
      apiKey: process.env.AI_API_KEY,
      baseUrl: process.env.AI_BASE_URL ?? 'https://openrouter.ai/api/v1',
      model,
      // Se não houver modelo de visão dedicado, cai no modelo de texto.
      modelVisao: process.env.AI_MODEL_VISAO || model,
    };
  }

  // Fallback: banco de dados (requer RLS ativo para ser seguro)
  const { data } = await supabaseAdmin
    .from('configuracoes')
    .select('chave, valor')
    .in('chave', ['ai_api_key', 'ai_base_url', 'ai_model', 'ai_model_visao']);

  const map: Record<string, string> = {};
  for (const row of data ?? []) {
    if (row.valor) map[row.chave] = row.valor;
  }

  const model = map['ai_model'] ?? 'meta-llama/llama-3.3-70b-instruct:free';
  return {
    apiKey: map['ai_api_key'] ?? '',
    baseUrl: map['ai_base_url'] ?? 'https://openrouter.ai/api/v1',
    model,
    modelVisao: map['ai_model_visao'] || model,
  };
}

export async function saveAIConfig(cfg: Partial<AIConfig>): Promise<void> {
  const rows: { chave: string; valor: string; updated_at: string }[] = [];
  const now = new Date().toISOString();
  if (cfg.apiKey !== undefined) rows.push({ chave: 'ai_api_key', valor: cfg.apiKey, updated_at: now });
  if (cfg.baseUrl !== undefined) rows.push({ chave: 'ai_base_url', valor: cfg.baseUrl, updated_at: now });
  if (cfg.model !== undefined) rows.push({ chave: 'ai_model', valor: cfg.model, updated_at: now });
  if (cfg.modelVisao !== undefined) rows.push({ chave: 'ai_model_visao', valor: cfg.modelVisao, updated_at: now });

  if (rows.length) {
    await supabaseAdmin.from('configuracoes').upsert(rows, { onConflict: 'chave' });
  }
}
