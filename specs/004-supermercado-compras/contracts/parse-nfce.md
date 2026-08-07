# Contract: POST /api/compras/parse-nfce

Única rota de servidor da feature. Busca a página pública da NFC-e e usa a IA para extrair itens e sugerir o produto correspondente da lista. Segue o padrão de `src/app/api/read-image/route.ts` (autenticação via `requireAuth`, IA via `getAIConfig`/`buildAIHeaders`).

## Autenticação

- `requireAuth(req)` — retorna 401 se não autenticado.

## Request

`Content-Type: application/json`

```json
{
  "url": "https://www.fazenda.<uf>.gov.br/...chave=NFCe...",
  "produtos": [{ "id": "uuid", "nome": "Ovo" }]
}
```

- `url` (string, obrigatório): link da NFC-e obtido pelo QR Code. Validar que é http(s).
- `produtos` (array, obrigatório): lista atual de produtos ativos, para a IA sugerir correspondência.

## Comportamento

1. Aplicar apelidos aprendidos: o client pode enviar já filtrado, mas o casamento por `compras_apelidos` é feito na gravação (client). Esta rota foca em extrair + sugerir.
2. `fetch(url)` server-side (com timeout) para obter o HTML da consulta pública. Erro de rede → 502.
3. Extrair o texto relevante e enviar à IA (endpoint OpenAI-compatível), pedindo SOMENTE JSON.
4. Retornar os itens com uma sugestão de `produto_id` (ou `null`).

## Response 200

```json
{
  "data": "2026-07-05",
  "chave_nfe": "NFCe35...",
  "total": 187.45,
  "itens": [
    {
      "nome_cupom": "OVO BRANCO GDE 30UN",
      "valor": 18.90,
      "quantidade": 1,
      "produto_id_sugerido": "uuid-do-ovo",
      "confianca": "alta"
    },
    {
      "nome_cupom": "REFRIG XPTO 2L",
      "valor": 8.50,
      "quantidade": 1,
      "produto_id_sugerido": null,
      "confianca": "baixa"
    }
  ]
}
```

- `produto_id_sugerido`: `uuid` de um produto existente, ou `null` quando a IA não identificar (aciona o campo escolher/adicionar na UI — FR-009a).
- `confianca`: `"alta" | "media" | "baixa"` (a UI pode destacar itens de baixa confiança para conferência).

## Erros

| Status | Quando |
|--------|--------|
| 400 | `url` ausente/ inválida ou `produtos` ausente |
| 401 | não autenticado |
| 502 | falha ao buscar a página da SEFAZ |
| 503 | chave de IA não configurada (`getAIConfig` sem apiKey) |
| 500 | resposta da IA não é JSON válido |

## Notas

- Não persiste nada — apenas lê e sugere. A gravação (`compras`, `compras_itens`, `compras_apelidos`) é feita pelo client após a conferência do usuário, via Supabase anon.
- Idempotência de gravação garantida por `compras.chave_nfe UNIQUE`: reenviar o mesmo cupom não duplica a compra.
