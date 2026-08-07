# Data Model: Aba de Chat com IA

**Phase 1**. Reforço: esta feature **não cria tabelas novas**. O único destino persistido é a tabela `transacoes` já existente. As entidades abaixo, salvo `Transacao`, são estruturas **em memória** (estado da sessão) — tipos TypeScript em `src/types/index.ts`.

## Entidades persistidas (reuso)

### Transacao (existente — `transacoes`)

Campos relevantes usados pelo chat ao gravar (shape idêntico ao `TransactionForm`):

| Campo | Tipo | Regra |
|---|---|---|
| `descricao` | string | obrigatório; para parcela, sufixo `(i/n)` |
| `valor` | number | positivo; formato BR (vírgula decimal) interpretado antes |
| `data_transacao` | string `YYYY-MM-DD` | obrigatório; expressões relativas resolvidas para data concreta |
| `data_fatura` | string \| null | igual a `data_transacao` à vista; +i meses por parcela |
| `tipo` (derivado) | `'despesa' \| 'receita'` | define quais campos aplicam |
| `categoria_id` | string \| null | só despesa; null se não resolvida ("outros"/sinalizada) |
| `metodo_pagamento_id` | string \| null | só despesa; perguntado se faltar (FR-003a) |
| `origem_receita_id` | string \| null | só receita; perguntado se faltar |
| `criado_por` | string | membro responsável; perguntado se faltar (default = 1º membro só se usuário aceitar) |
| `parcela_num` / `parcela_total` / `grupo_parcela` | number/string \| null | preenchidos quando parcelado |
| `hash_importacao` | string \| null | preenchido só na importação em lote (`fingerprint#ordinal`) para dedup |

**Validações** (antes de habilitar Confirmar): `valor > 0`; `data_transacao` válida; despesa com `categoria_id` resolvida ou marcada como "outros"; `camposFaltando` vazio.

## Entidades de sessão (em memória — novos tipos TS)

### MensagemChat

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | uuid client-side |
| `autor` | `'user' \| 'assistant'` | |
| `conteudo` | string | texto exibido |
| `anexo` | `{ tipo: 'imagem' \| 'arquivo'; nome: string; previewUrl?: string } \| null` | anexo enviado |
| `proposta` | `PropostaTransacao \| PropostaLote \| null` | cartão embutido na mensagem do assistente |
| `criadaEm` | string ISO | ordenação |

Ciclo de vida: criada → renderizada; não persiste; some ao recarregar (FR-019).

### PropostaTransacao (US1/US2)

| Campo | Tipo | Notas |
|---|---|---|
| `tipo` | `'despesa' \| 'receita'` | |
| `descricao` | string | |
| `valor` | number | |
| `data` | string `YYYY-MM-DD` | |
| `categoria_id` | string \| null | resolvido a partir do nome sugerido |
| `metodo_pagamento_id` | string \| null | |
| `origem_receita_id` | string \| null | |
| `criado_por` | string \| null | |
| `parcelas` | number | default 1 |
| `camposFaltando` | string[] | ex.: `['metodo','criado_por']` → cartão incompleto |
| `confianca` | `'alta' \| 'media' \| 'baixa'` | vinda da IA (imagem) |
| `estado` | `'pendente' \| 'confirmada' \| 'cancelada'` | não grava enquanto `pendente`/`cancelada` |

**Transições**: `pendente` → (Confirmar, sem `camposFaltando`) → grava em `transacoes` → `confirmada`; `pendente` → (Cancelar/"não") → `cancelada`; ajuste por texto/edição no cartão atualiza campos e mantém `pendente`.

### PropostaLote (US3)

| Campo | Tipo | Notas |
|---|---|---|
| `itens` | `ItemLote[]` | lançamentos detectados |
| `total` | number | soma dos itens ativos |
| `quantidade` | number | itens ativos |
| `ignorados` | number | detectados como duplicados (não gravam) |
| `estado` | `'pendente' \| 'confirmada' \| 'cancelada'` | |

### ItemLote

| Campo | Tipo | Notas |
|---|---|---|
| `descricao` / `valor` / `data` / `tipo` | — | como `PropostaTransacao` |
| `hash` | string | `fingerprint#ordinal` (de `csvImport.ts`) |
| `duplicado` | boolean | true → não grava, conta em `ignorados` |
| `removido` | boolean | usuário tirou do lote antes de confirmar (FR-011) |

**Transições**: usuário pode marcar `removido`/ajustar item enquanto `pendente`; Confirmar grava apenas itens `!duplicado && !removido` com `hash_importacao` setado; informa quantos importados e quantos ignorados (FR-010).

## Relacionamentos

- `PropostaTransacao`/`PropostaLote` → produzem linhas em `transacoes` **somente após confirmação**.
- `ItemLote.hash` ↔ `transacoes.hash_importacao` (chave de idempotência da importação).
- `categoria_id`/`metodo_pagamento_id`/`origem_receita_id` referenciam as tabelas/listas já carregadas (`categorias`, `metodos_pagamento`, `origens_receita`).
