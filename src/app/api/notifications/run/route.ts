import { NextRequest, NextResponse } from 'next/server';
import webpush from 'web-push';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { contasPendentes, hojeSP, agoraMinutosSP, type ContaPendente } from '@/lib/notifications';
import { montarResumoSemanal } from '@/lib/resumo-semanal';
import { getPushConfig, type PushConfig } from '@/lib/push-config';
import { compararSegredo } from '@/lib/pluggy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Configuração VAPID tardia: chamada só no envio real, dentro do handler.
// Evita que o build ("collect page data") execute setVapidDetails e estoure
// com "No key set vapidDetails.publicKey" quando as chaves não existem no build.
// Sem cache entre requisições: as chaves podem ser regeradas pela tela de
// Configurações, e um valor memorizado continuaria assinando com a chave antiga.
function garantirVapid(cfg: PushConfig) {
  webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
}

type Tipo = 'hoje' | 'amanha' | 'semanal';

interface Assinatura {
  endpoint: string;
  p256dh: string;
  auth: string;
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function addDaysISO(iso: string, dias: number): string {
  const [a, m, d] = iso.split('-').map(Number);
  const dt = new Date(a, m - 1, d + dias);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function horarioParaMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function montarPayload(tipo: Tipo, contas: ContaPendente[], dataISO: string) {
  const quando = tipo === 'hoje' ? 'hoje' : 'amanhã';
  const plural = contas.length > 1;
  const title = plural ? `Contas vencem ${quando}` : `Conta vence ${quando}`;
  const MAX = 6;
  const linhas = contas.slice(0, MAX).map((c) =>
    c.valor != null ? `${c.descricao} · ${brl.format(c.valor)}` : c.descricao
  );
  if (contas.length > MAX) linhas.push(`e mais ${contas.length - MAX}`);
  return JSON.stringify({
    title,
    body: linhas.join('\n'),
    tag: `pagamentos-${tipo}-${dataISO}`,
    url: '/contas-a-pagar',
    tipo,
  });
}

export async function POST(req: NextRequest) {
  const pushCfg = await getPushConfig();
  const token = req.headers.get('Authorization')?.replace('Bearer ', '');
  // Segredo ausente nunca autoriza: sem isso, uma instalação recém-criada (sem
  // chaves geradas) aceitaria qualquer requisição sem Authorization.
  if (!token || !pushCfg.cronSecrets.some(s => compararSegredo(s, token))) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  const url = new URL(req.url);
  const dryRun = url.searchParams.get('dry_run') === '1';
  const force = url.searchParams.get('force') === '1';

  try {
    // Gate de horário com catch-up: envia quando agora >= notif_horario (>=, não igualdade).
    const { data: cfg } = await supabaseAdmin
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'notif_horario')
      .maybeSingle();
    const horario = cfg?.valor ?? '09:00';
    // O agendamento só roda às 9h e às 21h: horário depois das 21h (salvo quando a tela
    // aceitava qualquer hora) nunca seria alcançado e os lembretes parariam de vez.
    const limite = Math.min(horarioParaMinutos(horario), 21 * 60);

    if (!force && agoraMinutosSP() < limite) {
      return NextResponse.json({ ran: false, skipped: 'not-time', horario });
    }

    const { data: subs } = await supabaseAdmin
      .from('push_subscriptions')
      .select('endpoint, p256dh, auth')
      .eq('ativo', true);

    if (!subs || subs.length === 0) {
      return NextResponse.json({ ran: false, skipped: 'no-active-devices' });
    }

    const hoje = hojeSP();
    const alvos: { tipo: Tipo; dataISO: string }[] = [
      { tipo: 'hoje', dataISO: hoje.iso },
      { tipo: 'amanha', dataISO: addDaysISO(hoje.iso, 1) },
    ];

    const resultado: { tipo: Tipo; contas: number; dispositivos: number; skipped?: string }[] = [];

    for (const { tipo, dataISO } of alvos) {
      // Idempotência por (dia de hoje, tipo).
      const { data: jaEnviado } = await supabaseAdmin
        .from('notificacoes_enviadas')
        .select('id')
        .eq('data_referencia', hoje.iso)
        .eq('tipo', tipo)
        .maybeSingle();

      if (jaEnviado && !dryRun) {
        resultado.push({ tipo, contas: 0, dispositivos: 0, skipped: 'already-sent' });
        continue;
      }

      const contas = await contasPendentes(dataISO);
      if (contas.length === 0) {
        resultado.push({ tipo, contas: 0, dispositivos: 0, skipped: 'no-bills' });
        continue;
      }

      if (dryRun) {
        resultado.push({ tipo, contas: contas.length, dispositivos: subs.length, skipped: 'dry-run' });
        continue;
      }

      garantirVapid(pushCfg);
      const payload = montarPayload(tipo, contas, dataISO);
      let entregues = 0;
      const expiradas: string[] = [];

      await Promise.all(
        (subs as Assinatura[]).map(async (s) => {
          try {
            await webpush.sendNotification(
              { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
              payload,
              // Sem urgency alta o FCM entrega em prioridade normal, e o Android
              // em Doze segura a mensagem até a próxima janela de manutenção —
              // por isso o lembrete das 09:00 não aparecia no celular parado.
              // TTL de 12h: lembrete de vencimento não serve no dia seguinte.
              { urgency: 'high', TTL: 43200 }
            );
            entregues++;
          } catch (err) {
            const status = (err as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) expiradas.push(s.endpoint);
            // Sem isso, 400/403 (VAPID, payload) somem sem deixar rastro.
            else console.error('push falhou', status, s.endpoint, (err as { body?: string }).body);
          }
        })
      );

      if (expiradas.length) {
        await supabaseAdmin.from('push_subscriptions').delete().in('endpoint', expiradas);
      }

      await supabaseAdmin
        .from('notificacoes_enviadas')
        .insert({ data_referencia: hoje.iso, tipo, total_contas: contas.length });

      resultado.push({ tipo, contas: contas.length, dispositivos: entregues });
    }

    // Resumo da semana: só às segundas, uma vez, no mesmo cron das contas.
    const ehSegunda = new Date(`${hoje.iso}T12:00:00`).getDay() === 1;
    if (ehSegunda || force) {
      const { data: jaEnviado } = await supabaseAdmin
        .from('notificacoes_enviadas')
        .select('id')
        .eq('data_referencia', hoje.iso)
        .eq('tipo', 'semanal')
        .maybeSingle();

      if (jaEnviado && !dryRun) {
        resultado.push({ tipo: 'semanal', contas: 0, dispositivos: 0, skipped: 'already-sent' });
      } else {
        const resumo = await montarResumoSemanal(hoje.iso);
        if (!resumo) {
          resultado.push({ tipo: 'semanal', contas: 0, dispositivos: 0, skipped: 'no-data' });
        } else if (dryRun) {
          resultado.push({ tipo: 'semanal', contas: 1, dispositivos: subs.length, skipped: 'dry-run' });
        } else {
          garantirVapid(pushCfg);
          const payload = JSON.stringify({
            title: 'Resumo da semana',
            body: resumo.frase,
            tag: `resumo-semanal-${hoje.iso}`,
            url: '/dashboard',
            tipo: 'semanal',
          });
          let entregues = 0;
          await Promise.all(
            (subs as Assinatura[]).map(async (s) => {
              try {
                // Sem urgência alta: resumo não é lembrete de vencimento.
                await webpush.sendNotification(
                  { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
                  payload,
                  { urgency: 'normal', TTL: 86400 }
                );
                entregues++;
              } catch (err) {
                console.error('push semanal falhou', (err as { statusCode?: number }).statusCode);
              }
            })
          );
          await supabaseAdmin
            .from('notificacoes_enviadas')
            .insert({ data_referencia: hoje.iso, tipo: 'semanal', total_contas: 0 });
          resultado.push({ tipo: 'semanal', contas: 1, dispositivos: entregues });
        }
      }
    }

    return NextResponse.json({ ran: true, dry_run: dryRun, sent: resultado });
  } catch (err) {
    console.error('Erro notifications/run:', err);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
