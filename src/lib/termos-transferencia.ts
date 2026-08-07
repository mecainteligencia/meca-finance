import { supabaseAdmin } from './supabase-admin';

/**
 * Lista de contas próprias / contrapartes tratadas como transferência interna.
 * SOMENTE servidor (usa service role) — no client, consulte `transferencia_termos`
 * direto pelo client anon, como faz o ImportWizard.
 */
export async function getTermosTransferencia(): Promise<string[]> {
  const { data } = await supabaseAdmin.from('transferencia_termos').select('termo');
  return (data ?? []).map(t => t.termo as string).filter(Boolean);
}
