import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { hojeSP, ultimoDiaDoMes } from '@/lib/notifications';
import { parcelaAtiva } from '@/lib/dateUtils';
import { compararSegredo } from '@/lib/pluggy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Janela publicada: o Google/Apple rebusca o feed sozinho, então a janela
// desliza junto com o mês atual — não precisa gerar anos de eventos.
const MESES_ATRAS = 1;
const MESES_ADIANTE = 12;

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Escape de TEXT do RFC 5545: sem isso uma vírgula no nome quebra o arquivo. */
function esc(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function ymd(ano: number, mes: number, dia: number): string {
  return `${ano}${String(mes).padStart(2, '0')}${String(dia).padStart(2, '0')}`;
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token');
  const { data: cfg } = await supabaseAdmin
    .from('configuracoes')
    .select('valor')
    .eq('chave', 'calendario_token')
    .maybeSingle();

  // 404 em vez de 401: um feed de calendário não deve confirmar que existe.
  if (!token || !cfg?.valor || !compararSegredo(cfg.valor, token)) {
    return new NextResponse('Não encontrado', { status: 404 });
  }

  const { data: contas } = await supabaseAdmin
    .from('contas_agendadas')
    .select('id, nome, valor_previsto, dia_vencimento, total_parcelas, mes_inicio, ano_inicio')
    .eq('ativo', true);

  const hoje = hojeSP();
  const dtstamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

  const linhas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Financeiro//Contas a pagar//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Contas a pagar',
    'X-WR-TIMEZONE:America/Sao_Paulo',
  ];

  for (let offset = -MESES_ATRAS; offset <= MESES_ADIANTE; offset++) {
    const ref = new Date(hoje.ano, hoje.mes - 1 + offset, 1);
    const ano = ref.getFullYear();
    const mes = ref.getMonth() + 1;

    for (const c of contas ?? []) {
      if (!parcelaAtiva(c, ano, mes)) continue;
      // Mesmo clamp das notificações: dia 31 vence no último dia em fevereiro.
      const dia = Math.min(c.dia_vencimento, ultimoDiaDoMes(ano, mes));
      const inicio = ymd(ano, mes, dia);
      // DTEND é exclusivo: evento de dia inteiro termina no dia seguinte.
      const fim = new Date(ano, mes - 1, dia + 1);
      const titulo = c.valor_previsto != null
        ? `${c.nome} · ${brl.format(c.valor_previsto)}`
        : c.nome;

      linhas.push(
        'BEGIN:VEVENT',
        // UID estável por (conta, mês): reeditar o feed atualiza, não duplica.
        `UID:${c.id}-${ano}${String(mes).padStart(2, '0')}@financeiro-od`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART;VALUE=DATE:${inicio}`,
        `DTEND;VALUE=DATE:${ymd(fim.getFullYear(), fim.getMonth() + 1, fim.getDate())}`,
        `SUMMARY:${esc(titulo)}`,
        'TRANSP:TRANSPARENT',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        // 15h antes da meia-noite do vencimento = 09:00 do dia anterior.
        'TRIGGER:-PT15H',
        `DESCRIPTION:${esc(titulo)}`,
        'END:VALARM',
        'END:VEVENT'
      );
    }
  }

  linhas.push('END:VCALENDAR');

  return new NextResponse(linhas.join('\r\n'), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="contas-a-pagar.ics"',
      'Cache-Control': 'no-store',
    },
  });
}
