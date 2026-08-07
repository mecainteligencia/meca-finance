# Implementation Plan: Notificações de Pagamento

**Branch**: `001-payment-notifications` | **Date**: 2026-07-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-payment-notifications/spec.md`

## Summary

Enviar notificações push (Web Push/VAPID) lembrando o usuário de contas a pagar — uma em D-1 e outra em D — mesmo com o PWA fechado, no horário que ele configurar. A abordagem: assinatura push no cliente salva no Supabase; uma rota Next.js (`/api/notifications/run`) protegida por segredo calcula as contas pendentes do dia e dispara os pushes com a lib `web-push`; o **pg_cron** do Supabase chama essa rota a cada minuto via **pg_net**, e a própria rota decide se o minuto atual (fuso America/Sao_Paulo) bate com o horário configurado. Isso mantém toda a lógica em TypeScript no código existente e usa o Supabase apenas como relógio.

## Technical Context

**Language/Version**: TypeScript 5, Next.js 14.2.5 (App Router), React 18, Node (Vercel runtime)

**Primary Dependencies**: `@supabase/supabase-js` (já presente), `date-fns` + fuso (já presente), **`web-push`** (nova, envio VAPID no servidor). Extensões Postgres **pg_cron** + **pg_net** (agendador).

**Storage**: Supabase Postgres. Novas tabelas `push_subscriptions` (com flag `ativo` por dispositivo) e `notificacoes_enviadas`; nova chave `notif_horario` na tabela `configuracoes` existente. O opt-out é per-device (coluna `ativo`), não uma chave global.

**Testing**: Verificação manual guiada (quickstart.md) — sem framework de testes no projeto. Rota aceita `?dry_run=1` e `?force=1` para teste.

**Target Platform**: PWA instalado — Android (Chrome) e iOS 16.4+ (adicionado à Tela de Início). Navegador desktop como bônus.

**Project Type**: Web app single-project (Next.js). Sem backend separado.

**Performance Goals**: Envio para poucos dispositivos (app familiar). Cron a cada minuto = ~1440 pings/dia, no-op barato exceto no minuto configurado.

**Constraints**: Notificação deve funcionar com app fechado (exige Web Push server-side); horário no fuso America/Sao_Paulo; sem duplicar envio no mesmo dia/gatilho.

**Scale/Scope**: 1 conta (casal), poucos dispositivos, ~17 contas agendadas + transações com vencimento. Escopo: 3 rotas/telas + service worker + 1 rota de envio + 1 job de cron.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

O arquivo `.specify/memory/constitution.md` está com o template não preenchido — não há princípios ratificados a impor. Aplica-se o princípio padrão do usuário (YAGNI / modo ponytail):

- **Isso precisa existir?** Sim — notificação com app fechado só é possível via push server-side; não há caminho client-only confiável.
- **A plataforma resolve?** Sim — Web Push API + VAPID é a feature nativa; usada diretamente, sem serviço terceiro (OneSignal/Firebase).
- **O mínimo que funciona?** Reusar `configuracoes` (key-value) para o horário em vez de tabela de settings; opt-out como uma coluna `ativo` na própria assinatura (per-device de graça, sem contas de usuário); reusar o `sw.js` existente; agendador com pg_cron a cada minuto decidindo no app, sem lógica de horário duplicada no cron; sender como rota Next.js reusando queries/datas já existentes.

**Resultado**: PASS (sem violações; sem entradas em Complexity Tracking).

✅ **Segurança (RLS) — RESOLVIDO no código, pendente aplicar no banco**: o advisor reportava **RLS desabilitado** em todas as tabelas. O código foi ajustado para que todo acesso server-side sem sessão de usuário use a **service role key** (`src/lib/supabase-admin.ts`), que ignora RLS — assim habilitar RLS não quebra as rotas de IA. A migração está em `schema_v4_rls.sql` (raiz do repo), cobrindo as 9 tabelas existentes + as 2 novas. **Ordem segura**: (1) deploy do código, (2) definir `SUPABASE_SERVICE_ROLE_KEY` no ambiente, (3) rodar o SQL. Detalhes no próprio arquivo.

## Project Structure

### Documentation (this feature)

```text
specs/001-payment-notifications/
├── plan.md              # Este arquivo
├── research.md          # Decisões técnicas (Fase 0)
├── data-model.md        # Entidades e migração SQL (Fase 1)
├── quickstart.md        # Setup de VAPID/cron e roteiro de teste (Fase 1)
├── contracts/           # Contratos das rotas e do payload push (Fase 1)
│   ├── api-notifications.md
│   └── push-payload.md
└── tasks.md             # Gerado por /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── app/
│   ├── api/
│   │   └── notifications/
│   │       ├── run/route.ts          # NOVO: cron chama; calcula pendências e envia push
│   │       └── subscribe/route.ts    # NOVO: salva/remove a assinatura push do dispositivo
│   └── configuracoes/
│       └── page.tsx                  # EDIT: seção "Notificações" (toggle + horário + botão ativar)
├── components/
│   └── Configuracoes/
│       └── NotificacoesConfig.tsx    # NOVO: UI de ativação, permissão e horário
├── lib/
│   ├── push.ts                       # NOVO: subscribe/unsubscribe no cliente + VAPID public key
│   └── notifications.ts              # NOVO: cálculo das contas due (hoje/amanhã) reusando regras existentes
└── ...

public/
└── sw.js                             # EDIT: handlers 'push' e 'notificationclick'

specs/001-payment-notifications/data-model.md   # migração SQL (tabelas + pg_cron/pg_net)
```

**Structure Decision**: Single-project Next.js existente. A feature adiciona duas rotas de API sob `src/app/api/notifications/`, um componente de configurações, dois módulos em `src/lib/`, e estende o `public/sw.js` já usado pelo PWA. O agendamento vive no banco (pg_cron/pg_net) e é entregue como SQL em `data-model.md`.

## Complexity Tracking

> Nenhuma violação de constituição a justificar — seção intencionalmente vazia.
