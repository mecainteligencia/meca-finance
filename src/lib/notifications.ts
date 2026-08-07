import { supabaseAdmin } from './supabase-admin';
import { parcelaAtiva } from './dateUtils';

export interface ContaPendente {
  descricao: string;
  valor: number | null;
}

const TZ = 'America/Sao_Paulo';

/** Data de hoje no fuso de São Paulo, como componentes e ISO (YYYY-MM-DD). */
export function hojeSP(): { ano: number; mes: number; dia: number; iso: string } {
  // en-CA formata como YYYY-MM-DD.
  const iso = new Date().toLocaleDateString('en-CA', { timeZone: TZ });
  const [ano, mes, dia] = iso.split('-').map(Number);
  return { ano, mes, dia, iso };
}

/** Hora atual (minutos desde 00:00) no fuso de São Paulo. */
export function agoraMinutosSP(): number {
  const hhmm = new Date().toLocaleTimeString('en-GB', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function ultimoDiaDoMes(ano: number, mes: number): number {
  return new Date(ano, mes, 0).getDate();
}

/**
 * Contas a pagar pendentes com vencimento na data informada (YYYY-MM-DD),
 * a partir da agenda (contas_agendadas + pagamentos_mensais). Transações não
 * entram: são registro do que já foi pago. Usa service role (ignora RLS).
 */
export async function contasPendentes(dataISO: string): Promise<ContaPendente[]> {
  const [ano, mes, dia] = dataISO.split('-').map(Number);
  const ultimoDia = ultimoDiaDoMes(ano, mes);

  const [{ data: agendadas }, { data: pagos }] = await Promise.all([
    supabaseAdmin
      .from('contas_agendadas')
      .select('id, nome, valor_previsto, dia_vencimento, total_parcelas, mes_inicio, ano_inicio')
      .eq('ativo', true),
    supabaseAdmin
      .from('pagamentos_mensais')
      .select('conta_id')
      .eq('ano', ano)
      .eq('mes', mes)
      .eq('pago', true),
  ]);

  const pagosIds = new Set((pagos ?? []).map((p) => p.conta_id));

  return (agendadas ?? [])
    .filter((c) => {
      if (pagosIds.has(c.id)) return false;
      if (!parcelaAtiva(c, ano, mes)) return false;
      // Clamp: dia_vencimento além do fim do mês vence no último dia (ex.: 31 em fevereiro).
      const diaEfetivo = Math.min(c.dia_vencimento, ultimoDia);
      return diaEfetivo === dia;
    })
    .map((c) => ({ descricao: c.nome, valor: c.valor_previsto ?? null }));
}
