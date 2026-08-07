# Research: Notificações de Pagamento

Decisões técnicas para o plano. Todas as incógnitas do Technical Context resolvidas.

## D1 — Mecanismo de notificação com app fechado

- **Decisão**: Web Push API com VAPID, service worker recebendo o evento `push`.
- **Rationale**: É a única forma confiável de exibir notificação com o PWA fechado, em Android (Chrome) e iOS 16.4+ (PWA na Tela de Início). A API de Push é nativa da plataforma — topo da escada YAGNI.
- **Alternativas rejeitadas**:
  - *Notification Triggers API (`showTrigger`/`TimestampTrigger`)*: agenda notificação local sem servidor, mas é experimental, só Chromium, e não confiável quando o app está fechado. Não funciona em iOS. Rejeitada.
  - *`setTimeout`/`setInterval` no cliente*: só roda com o app aberto. Não atende.
  - *Firebase Cloud Messaging / OneSignal*: dependência e conta de terceiros desnecessárias para um app familiar; VAPID puro entrega o mesmo com menos peças.

## D2 — Biblioteca de envio no servidor

- **Decisão**: `web-push` (npm) numa rota Next.js (Node runtime).
- **Rationale**: Faz a assinatura VAPID e o encriptado do payload (aes128gcm) por baixo; é o padrão de fato. Roda no runtime Node da Vercel. Mantém o envio no mesmo código TS onde já vivem as queries Supabase e `date-fns`.
- **Alternativas rejeitadas**:
  - *Supabase Edge Function (Deno) com `npm:web-push`*: funciona, mas espalha a lógica em outra runtime/deploy. Toda a regra de "conta pendente" já está em TS no Next.js — manter lá é mais simples.
  - *Implementar VAPID/ECDH na mão*: reinventar cripto. Rejeitado.

## D3 — Agendador (disparar no horário configurável)

- **Decisão**: `pg_cron` executando a cada minuto + `pg_net` fazendo POST para `/api/notifications/run`. A **rota** decide se o minuto atual (America/Sao_Paulo) é igual ao `notif_horario` e se `notif_ativo` = true; caso contrário, no-op.
- **Rationale**: O horário é alterável em runtime pelo usuário. Um cron a cada minuto com a decisão no app evita reescrever a agenda do cron a cada mudança de horário. `pg_cron`+`pg_net` são suportados no Supabase e independem do plano da Vercel. ~1440 chamadas/dia é irrelevante.
- **Alternativas rejeitadas**:
  - *Vercel Cron*: no plano Hobby só permite execução **diária** e sem garantia de minuto exato — não atende horário arbitrário HH:MM. Dependeria de upgrade de plano.
  - *pg_cron com schedule dinâmico* (reescrever o cron quando muda o horário): mais partes móveis e um trigger para re-agendar. Rejeitado por complexidade.
  - *Recalcular horário no SQL do cron*: mistura regra de negócio no banco. Mantido mínimo: cron burro, decisão no app.

## D4 — Onde guardar preferências (ativo + horário)

- **Decisão**: Reusar a tabela `configuracoes` (key-value) com as chaves `notif_ativo` e `notif_horario` (formato `HH:MM`).
- **Rationale**: A tabela já existe e já é o padrão do projeto para settings (ver `src/lib/config.ts`). Zero migração de schema para as preferências.
- **Alternativas rejeitadas**: tabela dedicada `notificacao_config` — desnecessária para 2 campos globais.

## D5 — Registro de dispositivos (assinaturas push)

- **Decisão**: Nova tabela `push_subscriptions` (endpoint único, chaves p256dh/auth). Sem `user_id` (app single-user).
- **Rationale**: Cada dispositivo gera uma PushSubscription própria que precisa ser persistida para o servidor enviar. Endpoint é a chave natural (unique) para upsert e para remover assinaturas expiradas (410 Gone).

## D6 — Evitar envios duplicados (FR-010, SC-004)

- **Decisão**: Tabela `notificacoes_enviadas` com unique `(data_referencia, tipo)`, onde `tipo ∈ {'hoje','amanha'}`. A rota só envia se ainda não há registro do dia/gatilho; grava após enviar.
- **Rationale**: Como o cron pinga várias vezes (e o horário pode bater em >1 minuto por clock skew), precisamos de idempotência por dia+gatilho. Notificações são agrupadas (uma msg por gatilho, FR-008), então uma linha por `(data, tipo)` basta.

## D7 — Quais contas contam como "a pagar"

- **Decisão**: Unir as duas fontes já existentes no app:
  1. `contas_agendadas` (ativo=true, mês ativo por `mes_inicio`/`total_parcelas`) com `dia_vencimento` = dia de hoje/amanhã, **não** marcadas pagas em `pagamentos_mensais` para (ano, mês). Reusa a lógica de `PaymentAlerts.tsx`.
  2. `transacoes` com `valor < 0`, `data_fatura` = hoje/amanhã, `pago = false`. Reusa a lógica de `PaymentTracker.tsx`.
- **Rationale**: O usuário enxerga ambas como "contas a pagar" no app; notificar só uma fonte deixaria buracos. As regras de pendência já estão implementadas — extrair para `src/lib/notifications.ts` e reusar.
- **Edge conhecida**: `dia_vencimento` = 31 em meses curtos. Fora do escopo v1 (documentado em spec como assunção); tratar como "não vence" nesses meses ou clamp no último dia — decidir em tasks se surgir.

## D8 — Deep-link ao tocar a notificação (FR-003)

- **Decisão**: `notificationclick` no `sw.js` foca uma aba aberta ou abre `/pagamentos`.
- **Rationale**: `/pagamentos` já é a tela de contas a pagar. Simples e suficiente; sem roteamento por conta específica na v1.

## Segredos / Variáveis de ambiente

- `NEXT_PUBLIC_VAPID_PUBLIC_KEY` — chave pública VAPID (cliente usa para assinar).
- `VAPID_PRIVATE_KEY` — chave privada (servidor).
- `VAPID_SUBJECT` — `mailto:` de contato exigido pelo protocolo.
- `CRON_SECRET` — bearer que o pg_net envia e a rota `/run` valida.
- Geração das chaves VAPID: `npx web-push generate-vapid-keys` (documentado no quickstart).
