# Quickstart: Setup e Teste das Notificações

Passos para configurar o ambiente e validar a feature ponta a ponta.

## 1. Instalar dependência

```bash
npm install web-push
```

## 2. Gerar chaves VAPID (uma vez)

```bash
npx web-push generate-vapid-keys
```

Copie a `Public Key` e a `Private Key`.

## 3. Variáveis de ambiente

Adicione ao `.env.local` (e ao painel da Vercel em Production):

```bash
NEXT_PUBLIC_VAPID_PUBLIC_KEY=<public key>
VAPID_PRIVATE_KEY=<private key>
VAPID_SUBJECT=mailto:seu-email@exemplo.com
CRON_SECRET=<gere um segredo aleatório forte>

# Service role (NUNCA prefixar com NEXT_PUBLIC) — usada só no servidor pela rota /run
SUPABASE_SERVICE_ROLE_KEY=<service role key do painel Supabase>
```

## 4. Migração do banco

Rode o SQL de `data-model.md` no Supabase SQL Editor (tabelas + `configuracoes` default + `pg_cron`/`pg_net` + job). Substitua `<APP_URL>` pela URL da Vercel e `<CRON_SECRET>` pelo mesmo valor do `.env`.

## 5. Verificar o job de cron

```sql
select * from cron.job;                      -- deve listar 'notif-payments-tick'
select * from cron.job_run_details order by start_time desc limit 5;  -- execuções recentes
```

## 6. Teste manual da rota (sem esperar o horário)

```bash
# Dry-run: mostra o que enviaria, sem enviar
curl -s -X POST "http://localhost:3000/api/notifications/run?dry_run=1&force=1" \
  -H "Authorization: Bearer $CRON_SECRET" | jq

# Envio real forçado (ignora horário; respeita idempotência)
curl -s -X POST "http://localhost:3000/api/notifications/run?force=1" \
  -H "Authorization: Bearer $CRON_SECRET" | jq
```

## 7. Roteiro de validação (mapeado à spec)

| # | Passo | Esperado | Cobre |
|---|-------|----------|-------|
| 1 | Instalar o PWA no celular, abrir Configurações → ativar notificações | Navegador pede permissão; ao aceitar, `push_subscriptions` ganha 1 linha | US2 / FR-009 |
| 2 | Negar a permissão e tentar ativar | Mensagem orientando desbloquear nas configs do aparelho | US2 cenário 2 |
| 3 | Definir horário para ~2 min à frente; criar conta com vencimento **hoje** | No horário, chega push "Conta vence hoje" com nome e valor | US1 / US3 / FR-002 / FR-006 |
| 4 | Criar conta com vencimento **amanhã** | Chega push "Conta vence amanhã" | FR-001 |
| 5 | Marcar a conta como paga antes do horário | Nenhum push para ela | FR-004 / SC-002 |
| 6 | Duas contas no mesmo dia | Um único push listando as duas | FR-008 |
| 7 | Rodar `/run` duas vezes no mesmo minuto | Segundo run não reenvia (log idempotente) | FR-010 / SC-004 |
| 8 | Tocar na notificação | App abre em `/pagamentos` | FR-003 |
| 9 | Alterar o horário e salvar | Próximo envio ocorre no novo horário | US3 cenário 1 |
| 10 | Com 2 aparelhos ativos, desativar no aparelho A e disparar | A não recebe; B recebe (linha de A fica `ativo=false`, a de B intacta) | US4 / FR-005a |
| 11 | Reativar no aparelho A | Volta a receber sem refazer a permissão do sistema | US4 cenário 2 |

## 8. Diagnóstico

- Assinatura não salva → conferir `NEXT_PUBLIC_VAPID_PUBLIC_KEY` no cliente e HTTPS (push exige HTTPS; localhost ok).
- Push não chega → ver retorno de `/run`; `404/410` remove assinatura (reative no aparelho).
- Cron não dispara → `cron.job_run_details`; confirmar `pg_net` habilitado e `<APP_URL>`/secret corretos.
- iOS: só funciona com o app **adicionado à Tela de Início** (iOS 16.4+), não no Safari comum.
