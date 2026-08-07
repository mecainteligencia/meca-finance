# Contract: `POST /api/assistant`

Orquestrador de intenção. Recebe o histórico da conversa + contexto financeiro do mês e retorna **uma resposta textual** (pergunta) **ou uma proposta de transação** derivada de texto. Reutiliza `getAIConfig`/`buildAIHeaders` e `requireAuth`.

Cobre: FR-002, FR-003, FR-003a, FR-007, FR-012, FR-013, FR-014, FR-016, FR-017, FR-018, FR-020.

## Auth

`requireAuth(req)` — mesma proteção das demais rotas. 401 se ausente/inválido.

## Request

```jsonc
{
  "mensagens": [ { "role": "user" | "assistant", "content": "string" } ],  // histórico da sessão
  "contexto": {
    "mes": 7, "ano": 2026,
    "resumo": { "saldoAVista": 0, "totalFixos": 0, "totalVariaveis": 0, "totalFaturasCartao": 0 },
    "transacoes": [ { "descricao": "string", "valor": -0, "categoria": "string|null", "data": "YYYY-MM-DD" } ],
    "categorias": [ { "id": "uuid", "nome": "string" } ],
    "metodos":    [ { "id": "uuid", "nome": "string" } ],
    "origens":    [ { "id": "uuid", "nome": "string" } ],
    "membros":    [ "string" ]
  }
}
```

## Response 200

Discriminada por `tipo`:

```jsonc
// (a) Pergunta / conversa
{ "tipo": "resposta", "conteudo": "Você gastou R$ 1.240,00 com mercado no mês atual." }

// (b) Proposta de transação a partir de texto
{
  "tipo": "proposta_transacao",
  "conteudo": "Registrar esta despesa?",           // fala do assistente
  "proposta": {
    "tipo": "despesa" | "receita",
    "descricao": "Mercado",
    "valor": 45.0,
    "data": "2026-07-04",
    "categoria_id": "uuid|null",
    "metodo_pagamento_id": "uuid|null",
    "origem_receita_id": "uuid|null",
    "criado_por": "string|null",
    "parcelas": 1,
    "camposFaltando": ["metodo_pagamento_id", "criado_por"],  // [] quando completa
    "confianca": "alta" | "media" | "baixa"
  }
}

// (c) Falta informação essencial (valor/tipo ambíguo) → pergunta objetiva
{ "tipo": "precisa_info", "conteudo": "Qual foi o valor?" }
```

### Regras

- IDs (`categoria_id`, `metodo_pagamento_id`, `origem_receita_id`) são resolvidos pelo **nome** contra as listas do `contexto`; se não casar, retornam `null` e o campo entra em `camposFaltando` (ou usa "outros" sinalizado, no caso de categoria).
- Nunca inventar `valor`: se ausente → `tipo: "precisa_info"` (FR-007).
- Datas relativas ("hoje","ontem","dia 5") resolvidas para `YYYY-MM-DD` no fuso local (FR-015).
- Perguntas sem dados no período → responder ausência, não fabricar (FR-013); deixar período explícito quando ambíguo (FR-014).

## Errors

| Status | Quando | Corpo |
|---|---|---|
| 400 | `mensagens` vazio | `{ "error": "Mensagem obrigatória" }` |
| 401 | sem auth | (de `requireAuth`) |
| 503 | IA não configurada | `{ "error": "Chave de IA não configurada..." }` |
| 502 | falha upstream / JSON inválido do modelo | `{ "error": "..." }` → fallback client: exibe erro, preserva mensagem (FR-017) |
| 500 | erro interno | `{ "error": "Erro interno" }` |

## Notas de implementação

- System prompt reusa o contexto financeiro de `/api/chat` + instrução de classificação ("responda SOMENTE JSON com campo `tipo`").
- Parse tolerante a markdown (reusar regex de `read-image`); em falha → degradar para `{tipo:"resposta"}` pedindo reformulação.
