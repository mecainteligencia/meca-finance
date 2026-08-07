# Contratos das Rotas de API

## POST `/api/notifications/subscribe`

Salva ou remove a assinatura push do dispositivo atual. Chamada pelo cliente após conceder permissão (US2).

**Auth**: sessão do app (mesma do restante das rotas cliente).

**Body — inscrever**:
```json
{
  "action": "subscribe",
  "subscription": {
    "endpoint": "https://fcm.googleapis.com/fcm/send/abc...",
    "keys": { "p256dh": "BModk...", "auth": "k9Xm..." }
  }
}
```

**Body — silenciar/reativar este dispositivo (US4)**:
```json
{ "action": "set-ativo", "endpoint": "https://fcm.googleapis.com/fcm/send/abc...", "ativo": false }
```

**Body — cancelar (remover assinatura)**:
```json
{ "action": "unsubscribe", "endpoint": "https://fcm.googleapis.com/fcm/send/abc..." }
```

**Comportamento**:
- `subscribe` → `upsert` em `push_subscriptions` por `endpoint` (grava `p256dh`, `auth`, `user_agent`, `ativo=true`).
- `set-ativo` → atualiza só a coluna `ativo` da assinatura desse `endpoint`. **Opt-out por dispositivo**: não toca nas outras assinaturas (FR-005a).
- `unsubscribe` → delete por `endpoint`.

**Respostas**:
| Status | Corpo | Quando |
|--------|-------|--------|
| 200 | `{ "ok": true, "ativo": true }` | salvo/atualizado/removido |
| 400 | `{ "error": "..." }` | body inválido / faltando keys |

---

## POST `/api/notifications/run`

Disparada pelo pg_cron a cada minuto. Decide se deve enviar e envia os pushes.

**Auth**: header `Authorization: Bearer <CRON_SECRET>`. Sem o segredo correto → `401`.

**Query params (teste)**:
- `?dry_run=1` — calcula e retorna o que enviaria, **sem** enviar push nem gravar log.
- `?force=1` — ignora a checagem de horário (mas ainda respeita o log de idempotência, salvo com `dry_run`).

**Algoritmo**:
1. Ler `notif_horario` de `configuracoes`. Calcular agora em America/Sao_Paulo. Se **`agora < notif_horario`** (ainda não chegou o horário de hoje) e não `force` → `200 {skipped:'not-time'}`.
   - **Gate com janela de catch-up** (não é minuto exato): a partir do horário configurado, qualquer tick subsequente do dia dispara — mas a idempotência por `(data, tipo)` garante um único envio. Assim, se o tick exato das `HH:MM` falhar, o próximo minuto ainda envia. Isso protege o SC-001 (100% dos lembretes).
2. Ler as `push_subscriptions` com `ativo=true`. Se nenhuma → `200 {skipped:'no-active-devices'}`.
3. Para `tipo` em `['hoje','amanha']`:
   - Se já existe `notificacoes_enviadas(data_hoje, tipo)` → pular (idempotência — é isto que evita reenvio a cada minuto após o horário).
   - Calcular `pendentes(D)` (D = hoje ou amanhã). Se vazio → pular.
   - Montar payload agrupado (FR-008) e enviar **apenas às assinaturas ativas** (FR-005a).
   - Remover assinaturas que retornarem `404/410`.
   - Gravar `notificacoes_enviadas(data_hoje, tipo, total_contas)`.
4. Retornar resumo.

> **Comparação de horário**: comparar `HH:MM` de `agora` (fuso America/Sao_Paulo) com `notif_horario` como string/minutos-do-dia — a condição é `>=`, não igualdade. `force=1` pula a checagem inteira.

**Resposta 200 (exemplo)**:
```json
{
  "ran": true,
  "sent": [
    { "tipo": "hoje", "contas": 2, "dispositivos": 1 },
    { "tipo": "amanha", "contas": 0, "dispositivos": 0 }
  ]
}
```

| Status | Quando |
|--------|--------|
| 200 | executou (mesmo que tenha pulado tudo) |
| 401 | `CRON_SECRET` ausente/errado |
| 500 | erro ao consultar/enviar (logado) |

**Segurança**: usa a **service role key** do Supabase no servidor (lê `push_subscriptions`, grava log). Nunca expor essa key ao cliente.
