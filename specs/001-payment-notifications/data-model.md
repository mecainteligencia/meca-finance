# Data Model: Notificações de Pagamento

## Entidades novas

### `push_subscriptions` — dispositivo inscrito

Assinatura Web Push de um aparelho/navegador. App single-user, sem `user_id`.

| Campo        | Tipo        | Regras |
|--------------|-------------|--------|
| id           | uuid PK     | default `uuid_generate_v4()` |
| endpoint     | text UNIQUE | URL do push service; chave natural para upsert e remoção |
| p256dh       | text        | chave pública do cliente (do `subscription.keys`) |
| auth         | text        | segredo de auth (do `subscription.keys`) |
| user_agent   | text NULL   | para o usuário reconhecer o aparelho na lista |
| **ativo**    | boolean     | default `true`. **Opt-out por dispositivo** (US4). `false` = silenciado só neste aparelho. |
| criado_em    | timestamptz | default `now()` |

- **Ciclo de vida**: criada no fluxo de ativação (US2) com `ativo=true`. O toggle de silenciar (US4) alterna `ativo` sem apagar a assinatura. Removida (delete) quando o envio recebe `404/410 Gone` (assinatura expirada) ou quando o usuário remove a permissão no aparelho.
- **Por que per-device resolve o "por pessoa"**: cada celular gera uma assinatura própria; como cada pessoa usa o próprio aparelho, o opt-out por dispositivo é independente entre as pessoas sem exigir contas de usuário separadas nem `user_id`.

### `notificacoes_enviadas` — log de idempotência

Impede envio duplicado por dia e gatilho (FR-010, SC-004).

| Campo           | Tipo        | Regras |
|-----------------|-------------|--------|
| id              | uuid PK     | default `uuid_generate_v4()` |
| data_referencia | date        | dia do envio (fuso America/Sao_Paulo) |
| tipo            | text        | `'hoje'` ou `'amanha'` (check) |
| enviado_em      | timestamptz | default `now()` |
| total_contas    | int NULL    | quantas contas entraram na notificação (diagnóstico) |

- **Unique** `(data_referencia, tipo)`: a rota só envia se não existir a linha; grava após enviar com sucesso.

### Preferências em `configuracoes` (tabela existente, sem migração de schema)

| chave          | valor (exemplos) | Regras |
|----------------|------------------|--------|
| `notif_horario`| `'09:00'`        | formato `HH:MM` 24h; default `'09:00'` (FR-006). Global/compartilhado. |

> Não há chave global de ativação: o "ligar/desligar" é per-device via `push_subscriptions.ativo`. O envio simplesmente não alcança dispositivos com `ativo=false` ou sem assinatura.

## Entidades reusadas (somente leitura para o cálculo de pendências)

- **`contas_agendadas`**: `nome`, `valor_previsto`, `dia_vencimento` (1–31), `ativo`, `total_parcelas`, `mes_inicio`. Contas recorrentes.
- **`pagamentos_mensais`**: `conta_id`, `ano`, `mes`, `pago`. Estado de pagamento mensal das recorrentes.
- **`transacoes`**: `descricao`, `valor` (<0 = despesa), `data_fatura` (vencimento), `pago`. Contas avulsas/parcelas.

## Regra de "conta pendente due em uma data D"

```
pendentes(D) =
  contas_agendadas onde ativo
    e mês(D) ativo (mes_inicio..mes_inicio+total_parcelas-1, ou sempre se total_parcelas nulo)
    e dia_vencimento = dia(D)
    e não existe pagamentos_mensais(conta_id, ano(D), mês(D), pago=true)
  ∪
  transacoes onde valor < 0
    e data_fatura = D
    e pago = false
```

A rota de envio no dia corrente calcula `pendentes(hoje)` → notificação `tipo='hoje'` e `pendentes(amanhã)` → notificação `tipo='amanha'`, e envia **apenas para `push_subscriptions` com `ativo=true`** (FR-005a).

## Migração SQL

As **tabelas** (`push_subscriptions` com `ativo`, `notificacoes_enviadas`), a **habilitação de RLS** e o default `notif_horario` já estão consolidados em **`schema_v4_rls.sql`** (raiz do repo) — o mesmo arquivo que corrige o advisor de RLS de todas as tabelas. Rode-o primeiro (seguindo a ordem de deploy documentada no cabeçalho dele).

Depois, adicione o **agendador** (não incluído no arquivo de RLS porque precisa de substituição de URL/segredo):

```sql
-- Extensões
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Job a cada minuto → POST na rota (a rota decide se o minuto bate com notif_horario).
-- Substituir <APP_URL> e <CRON_SECRET> pelos valores reais.
select cron.schedule(
  'notif-payments-tick',
  '* * * * *',
  $$
  select net.http_post(
    url     := '<APP_URL>/api/notifications/run',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <CRON_SECRET>'
    ),
    body    := '{}'::jsonb
  );
  $$
);
```

> **Nota RLS**: com o `schema_v4_rls.sql` aplicado, as tabelas ficam protegidas. A rota `/run` usa a **service role key** no servidor (ignora RLS) para ler assinaturas e gravar o log — nunca a anon key. Ver quickstart.
