# Contract: `POST /api/parse-extrato`

Extrai **múltiplos lançamentos** de um extrato enviado como imagem (base64) ou texto colado. Retorna um array de lançamentos brutos; a dedup por hash e a gravação acontecem no client (reuso de `csvImport.ts` + `chatActions.ts`). Reutiliza `getAIConfig`/`buildAIHeaders` e `requireAuth`.

Cobre: FR-008 (via imagem), FR-009. Dedup (FR-010) e ajuste/remoção de item (FR-011) são client-side.

> Para **CSV**, não usar esta rota: reaproveitar o parser determinístico `csvImport.ts` (sem IA).

## Auth

`requireAuth(req)` — 401 se ausente/inválido.

## Request

```jsonc
{
  // um dos dois:
  "base64": "string",              // imagem/print do extrato
  "mimeType": "image/jpeg",
  "texto": "string",               // OU texto colado do extrato

  "categorias": [ { "nome": "string" } ]  // opcional, para categoria_sugerida
}
```

## Response 200

```jsonc
{
  "lancamentos": [
    {
      "descricao": "string",
      "valor": 123.45,                 // sempre positivo
      "data": "YYYY-MM-DD",
      "tipo": "despesa" | "receita",
      "categoria_sugerida": "string|null"
    }
  ]
}
```

### Regras

- `valor` sempre positivo; `tipo` indica sinal. Formato BR normalizado (`1.234,56` → `1234.56`).
- Datas → `YYYY-MM-DD`.
- Se nada for detectado (imagem ilegível / texto sem lançamentos) → `{ "lancamentos": [] }` e o client informa que não conseguiu extrair (FR-016).

## Errors

| Status | Quando | Corpo |
|---|---|---|
| 400 | sem `base64` nem `texto` | `{ "error": "Extrato obrigatório (imagem ou texto)" }` |
| 401 | sem auth | (de `requireAuth`) |
| 503 | IA não configurada | `{ "error": "Chave de IA não configurada..." }` |
| 502 | falha upstream / JSON inválido | `{ "error": "..." }` (mesma taxonomia de status de `read-image`) |
| 500 | erro interno | `{ "error": "Erro interno" }` |

## Fluxo client após 200 (dedup + confirmação)

1. Carregar `Set<hash_importacao>` existentes: `supabase.from('transacoes').select('hash_importacao').not('hash_importacao','is',null)`.
2. Para cada `lancamento`, gerar `fingerprint#ordinal` (reusar `csvImport.ts`) → `hash`, marcar `duplicado` se já no `Set`.
3. (Opcional) refinar suspeitos com `POST /api/detect-duplicates`.
4. Montar `PropostaLote` (quantidade/total/ignorados), exibir cartão; usuário remove/ajusta itens (FR-011).
5. Confirmar → `inserirLote()` grava só `!duplicado && !removido` com `hash_importacao` setado; informar importados/ignorados (FR-010).
