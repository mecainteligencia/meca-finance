import { supabaseAdmin } from './supabase-admin';

export interface PushConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
  cronSecret: string;
}

/**
 * Config de notificação push. SOMENTE servidor.
 *
 * Prioridade: variáveis de ambiente > banco. Mesma regra do getAIConfig() —
 * quem já tinha as VAPID_* na Vercel antes da geração pelo app continua
 * funcionando sem mexer em nada. Sem as variáveis, vale o que foi gerado em
 * Configurações > Notificações.
 */
export async function getPushConfig(): Promise<PushConfig> {
  const { data } = await supabaseAdmin
    .from('configuracoes')
    .select('chave, valor')
    .in('chave', ['vapid_public_key', 'vapid_private_key', 'vapid_subject', 'cron_secret']);

  const map: Record<string, string> = {};
  for (const row of data ?? []) {
    if (row.valor) map[row.chave] = row.valor;
  }

  return {
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || map['vapid_public_key'] || '',
    privateKey: process.env.VAPID_PRIVATE_KEY || map['vapid_private_key'] || '',
    subject: process.env.VAPID_SUBJECT || map['vapid_subject'] || 'mailto:admin@example.com',
    cronSecret: process.env.CRON_SECRET || map['cron_secret'] || '',
  };
}
