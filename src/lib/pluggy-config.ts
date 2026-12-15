import { supabaseAdmin } from './supabase-admin';
import type { PluggyPerfil } from './pluggy';

export interface PluggyCredenciais {
  clientId: string;
  clientSecret: string;
  webhookSecret: string;
  viaEnv: boolean;
  webhookViaEnv: boolean;
}

export interface PluggyConfigCompleta {
  principal: PluggyCredenciais;
  secundario: PluggyCredenciais;
  syncAuto: boolean;
}

const CHAVES_DB = [
  'pluggy_client_id',
  'pluggy_client_secret',
  'pluggy_webhook_secret',
  'pluggy_client_id_2',
  'pluggy_client_secret_2',
  'pluggy_webhook_secret_2',
  'pluggy_sync_auto',
] as const;

/**
 * Config da Pluggy. SOMENTE servidor (usa supabaseAdmin).
 * Prioridade: variáveis de ambiente > tabela configuracoes no banco.
 * Suporta 1 ou 2 perfis (principal + secundario) para casais que usam duas
 * contas gratuitas do Meu Pluggy (até 5 bancos por CPF = até 10 no total).
 */
export async function getPluggyConfig(): Promise<PluggyConfigCompleta> {
  const { data } = await supabaseAdmin
    .from('configuracoes')
    .select('chave, valor')
    .in('chave', [...CHAVES_DB]);

  const map: Record<string, string> = {};
  for (const row of data ?? []) {
    if (row.valor) map[row.chave] = row.valor;
  }

  const principalViaEnv = !!(process.env.PLUGGY_CLIENT_ID && process.env.PLUGGY_CLIENT_SECRET);
  const secundarioViaEnv = !!(process.env.PLUGGY_CLIENT_ID_2 && process.env.PLUGGY_CLIENT_SECRET_2);

  return {
    principal: {
      clientId: process.env.PLUGGY_CLIENT_ID || map['pluggy_client_id'] || '',
      clientSecret: process.env.PLUGGY_CLIENT_SECRET || map['pluggy_client_secret'] || '',
      webhookSecret: process.env.PLUGGY_WEBHOOK_SECRET || map['pluggy_webhook_secret'] || '',
      viaEnv: principalViaEnv,
      webhookViaEnv: !!process.env.PLUGGY_WEBHOOK_SECRET,
    },
    secundario: {
      clientId: process.env.PLUGGY_CLIENT_ID_2 || map['pluggy_client_id_2'] || '',
      clientSecret: process.env.PLUGGY_CLIENT_SECRET_2 || map['pluggy_client_secret_2'] || '',
      webhookSecret: process.env.PLUGGY_WEBHOOK_SECRET_2 || map['pluggy_webhook_secret_2'] || '',
      viaEnv: secundarioViaEnv,
      webhookViaEnv: !!process.env.PLUGGY_WEBHOOK_SECRET_2,
    },
    syncAuto: map['pluggy_sync_auto'] === 'true',
  };
}

export async function getPluggyCredenciais(perfil: PluggyPerfil = 'principal'): Promise<PluggyCredenciais> {
  const cfg = await getPluggyConfig();
  return cfg[perfil];
}

export async function salvarPluggyCredenciais(input: {
  perfil: PluggyPerfil;
  clientId?: string;
  clientSecret?: string;
  webhookSecret?: string;
  limparWebhookSecret?: boolean;
  syncAuto?: boolean;
}) {
  const atual = await getPluggyCredenciais(input.perfil);
  const sufixo = input.perfil === 'secundario' ? '_2' : '';
  const now = new Date().toISOString();
  const rows: { chave: string; valor: string; updated_at: string }[] = [];

  // Quando definidas via env na Vercel, nunca sobrescreve no banco.
  if (!atual.viaEnv) {
    if (input.clientId !== undefined) {
      rows.push({ chave: `pluggy_client_id${sufixo}`, valor: input.clientId.trim(), updated_at: now });
    }
    if (input.clientSecret !== undefined && input.clientSecret !== '') {
      rows.push({ chave: `pluggy_client_secret${sufixo}`, valor: input.clientSecret.trim(), updated_at: now });
    }
  }

  if (!atual.webhookViaEnv) {
    if (input.limparWebhookSecret) {
      const { error } = await supabaseAdmin
        .from('configuracoes')
        .delete()
        .eq('chave', `pluggy_webhook_secret${sufixo}`);
      if (error) throw new Error(error.message);
    } else if (input.webhookSecret !== undefined && input.webhookSecret !== '') {
      rows.push({ chave: `pluggy_webhook_secret${sufixo}`, valor: input.webhookSecret.trim(), updated_at: now });
    }
  }

  if (input.syncAuto !== undefined) {
    rows.push({ chave: 'pluggy_sync_auto', valor: input.syncAuto ? 'true' : 'false', updated_at: now });
  }

  if (rows.length > 0) {
    const { error } = await supabaseAdmin
      .from('configuracoes')
      .upsert(rows, { onConflict: 'chave' });
    if (error) throw new Error(error.message);
  }
}
