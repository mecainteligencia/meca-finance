---
description: "Task list for Notificações de Pagamento"
---

# Tasks: Notificações de Pagamento

**Input**: Design documents from `/specs/001-payment-notifications/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Não solicitados (projeto sem framework de testes). A validação é o roteiro manual do `quickstart.md`.

**Organization**: Tarefas agrupadas por user story para implementação e teste independentes.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Pode rodar em paralelo (arquivos diferentes, sem dependências pendentes)
- **[Story]**: US1, US2, US3, US4

## Path Conventions

Projeto Next.js single-project: código em `src/`, service worker em `public/`, migração SQL na raiz.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Dependência e segredos necessários para push VAPID.

- [X] T001 Instalar a dependência de envio: `npm install web-push` (adiciona a `package.json`)
- [X] T002 Gerar chaves VAPID (`npx web-push generate-vapid-keys`) e adicionar ao `.env.local` (e ao painel da Vercel): `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`. `SUPABASE_SERVICE_ROLE_KEY` já foi adicionado ao `.env.local.example` na correção de RLS — garantir que o valor real esteja no `.env.local` e na Vercel.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Infra compartilhada por todas as stories: tabelas, service worker e helper de assinatura no cliente.

**⚠️ CRITICAL**: Nenhuma story pode ser concluída antes desta fase.

- [~] T003 **PARCIAL**. Feito via MCP: criadas `push_subscriptions` (com `ativo`) e `notificacoes_enviadas` com RLS próprio + default `notif_horario=09:00` (migração `create_notification_tables`). **Pendente (acoplado ao deploy)**: habilitar RLS nas 9 tabelas EXISTENTES — rodar `schema_v4_rls.sql` (idempotente, cobre tudo) SÓ APÓS deploy do código + `SUPABASE_SERVICE_ROLE_KEY` na Vercel, senão os recursos de IA em produção quebram.
- [X] T004 [P] Adicionar os handlers `push` e `notificationclick` em `public/sw.js` conforme `contracts/push-payload.md` (sem remover os handlers `install`/`activate`/`fetch` existentes).
- [X] T005 [P] Criar `src/lib/push.ts` (cliente): `subscribeDevice()` (pede permissão, cria PushSubscription com `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, registra o sw, envia ao `/api/notifications/subscribe`), `setDeviceAtivo(ativo)`, `unsubscribeDevice()`, `getEstadoNotificacoes()` (permissão + assinatura atual + `ativo`), e helper `urlBase64ToUint8Array`.

**Checkpoint**: Service worker recebe push e o cliente sabe assinar/mutar — stories podem começar.

---

## Phase 3: User Story 1 - Receber lembrete de pagamento (Priority: P1) 🎯 MVP

**Goal**: No horário configurado, o dispositivo recebe push "vence hoje" e "vence amanhã" com as contas pendentes.

**Independent Test**: Com um dispositivo assinado (via US2 ou inserindo uma linha em `push_subscriptions`), criar conta com vencimento hoje/amanhã e chamar `/api/notifications/run?force=1` — a notificação chega com nome e valor; conta paga não aparece.

### Implementation for User Story 1

- [X] T006 [P] [US1] Criar `src/lib/notifications.ts` (servidor): `contasPendentes(dataISO)` que une (a) `contas_agendadas` ativas no mês (`mes_inicio`/`total_parcelas`) com `dia_vencimento` = dia da data e sem `pagamentos_mensais(pago=true)` no (ano,mês), e (b) `transacoes` com `valor<0`, `data_fatura` = data, `pago=false`. Reusar a lógica de `PaymentAlerts.tsx`/`PaymentTracker.tsx`. Usa `supabaseAdmin`.
- [X] T007 [US1] Criar `src/app/api/notifications/run/route.ts` conforme `contracts/api-notifications.md`: valida `Authorization: Bearer CRON_SECRET`; gate de horário com **catch-up** — envia quando `agora (America/Sao_Paulo) >= notif_horario` (comparação `>=`, **não** minuto exato) a menos de `?force=1`; para `tipo` em `hoje`/`amanha` verifica idempotência em `notificacoes_enviadas` (é isto que garante um único envio mesmo com o gate `>=` disparando a cada minuto), calcula `contasPendentes`, monta o payload agrupado (FR-008) e envia com `web-push` a todas as assinaturas `ativo=true`; remove assinaturas `404/410`; grava o log. Suporta `?dry_run=1`. Usa `supabaseAdmin` + `VAPID_*`. Protege o SC-001 contra falha do tick exato.
- [ ] T008 [US1] Agendar o cron no Supabase: `create extension pg_cron`/`pg_net` e `cron.schedule('notif-payments-tick', '* * * * *', ...)` com POST para `<APP_URL>/api/notifications/run` e o header `Bearer <CRON_SECRET>` (SQL em `data-model.md`, substituir URL/segredo).

**Checkpoint**: Lembretes chegam no horário para dispositivos ativos.

---

## Phase 4: User Story 2 - Ativar notificações no app instalado (Priority: P2)

**Goal**: O usuário concede permissão e o dispositivo passa a receber (assinatura salva).

**Independent Test**: Em aparelho sem permissão, ativar nas configurações → o sistema pede permissão e `push_subscriptions` ganha uma linha `ativo=true`.

### Implementation for User Story 2

- [X] T009 [US2] Criar `src/app/api/notifications/subscribe/route.ts`: `POST` com `action` em `subscribe` (upsert por `endpoint`, `ativo=true`), `set-ativo` (atualiza só `ativo`) e `unsubscribe` (delete). Protegida por `requireAuth`. Usa `supabaseAdmin`.
- [X] T010 [US2] Criar `src/components/Configuracoes/NotificacoesConfig.tsx` com o fluxo de ativação: botão "Ativar notificações" que chama `push.subscribeDevice()`, trata permissão negada (mensagem orientando desbloquear no aparelho) e mostra o estado atual (ativo/inativo/sem suporte).
- [X] T011 [US2] Montar `<NotificacoesConfig />` na tela `src/app/configuracoes/page.tsx` (nova seção "Notificações").

**Checkpoint**: US1 + US2 funcionam: assinar no celular e receber os lembretes.

---

## Phase 5: User Story 4 - Silenciar notificações no meu aparelho (Priority: P2)

**Goal**: Opt-out por dispositivo, sem afetar os outros aparelhos.

**Independent Test**: Com 2 aparelhos ativos, desativar no A → no envio o A não recebe e o B recebe; a linha de A fica `ativo=false`, a de B intacta.

### Implementation for User Story 4

- [X] T012 [US4] Adicionar ao `NotificacoesConfig.tsx` um toggle "Receber notificações neste aparelho" que chama `push.setDeviceAtivo(bool)` (usa `action:'set-ativo'` da rota subscribe). Refletir o estado `ativo` da assinatura atual do dispositivo. (Depende de T010; mesma arquivo.)

**Checkpoint**: Cada pessoa controla o próprio recebimento de forma independente (FR-005a).

---

## Phase 6: User Story 3 - Configurar horário das notificações (Priority: P3)

**Goal**: Definir o horário (HH:MM) de envio, com default 09:00.

**Independent Test**: Alterar o horário para poucos minutos à frente e confirmar que o envio ocorre no novo horário.

### Implementation for User Story 3

- [X] T013 [US3] Adicionar ao `NotificacoesConfig.tsx` um seletor de horário que lê/grava a chave `notif_horario` em `configuracoes` (input `time`, default `09:00`). Leitura/escrita via client autenticado (RLS-safe). (Depende de T010; mesmo arquivo.)

**Checkpoint**: Todas as stories funcionais.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T014 Rodar o roteiro de validação do `quickstart.md` (passos 1–11) em Android instalado; conferir iOS 16.4+ (app na Tela de Início).
- [ ] T015 [P] Confirmar a correção de RLS em produção: `SUPABASE_SERVICE_ROLE_KEY` definido na Vercel, deploy feito, `schema_v4_rls.sql` aplicado, e as rotas de IA (`/api/suggest-meta`, `/api/analise-mensal`, chat) ainda funcionando.
- [X] T016 Tratar a edge de `dia_vencimento` 29–31 em meses curtos em `src/lib/notifications.ts` (decidir clamp para último dia do mês ou ignorar), conforme nota em `research.md` D7.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: sem dependências.
- **Foundational (Phase 2)**: depende do Setup. Bloqueia todas as stories.
- **US1 (Phase 3)**: depende da Foundational. Entrega o envio; para teste ponta a ponta precisa de ≥1 assinatura (via US2 ou linha manual).
- **US2 (Phase 4)**: depende da Foundational (T005 push.ts).
- **US4 (Phase 5)**: depende de US2 (T009 rota + T010 componente).
- **US3 (Phase 6)**: depende de T010 (mesmo componente); independente de US1/US4.
- **Polish (Phase 7)**: depende das stories desejadas.

### Ordem recomendada (MVP realista)

Foundational → **US2 (assinar)** → **US1 (enviar)** = primeiro incremento entregável (assinar + receber). Depois US4 (opt-out) e US3 (horário).

### Parallel Opportunities

- T004 (sw.js) e T005 (push.ts) em paralelo — arquivos diferentes.
- T006 (notifications.ts) em paralelo com o componente de UI de outra story.
- T012, T013 editam o mesmo `NotificacoesConfig.tsx` → **sequenciais**, não paralelos.

---

## Implementation Strategy

### MVP (assinar + receber)

1. Phase 1 (Setup) → Phase 2 (Foundational).
2. US2 (T009–T011): assinar no aparelho.
3. US1 (T006–T008): sender + cron.
4. **VALIDAR**: criar conta com vencimento hoje/amanhã, `run?force=1`, receber o push.

### Incremental

5. US4 (T012): opt-out por aparelho.
6. US3 (T013): horário configurável.
7. Polish (T014–T016).

## Notes

- Tarefas server-side usam `supabaseAdmin` (service role) — nunca a anon key.
- iOS exige o PWA adicionado à Tela de Início (16.4+).
- Commit após cada tarefa ou grupo lógico.
