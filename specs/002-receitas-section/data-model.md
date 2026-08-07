# Data Model: Seção Receita

Esta feature **não cria entidades novas**. Reutiliza as tabelas existentes abaixo.

## Entidade: Entrada de Receita  →  tabela `transacoes` (subconjunto)

Uma "entrada de receita" é uma linha de `transacoes` com `valor > 0` que não seja "pagamento de fatura".

| Campo | Tipo | Uso na seção Receita |
|-------|------|----------------------|
| `id` | uuid | Identificador; alvo de editar/excluir |
| `descricao` | text | Exibido na lista; editável |
| `valor` | numeric | Positivo (> 0). Exibido e somado no total |
| `data_transacao` | date | **Data da entrada** — critério de filtro por mês (FR-006) |
| `origem_receita_id` | uuid \| null | FK → `origens_receita`. Null ⇒ "Sem origem" (FR-009a/b) |
| `criado_por` | text | Preenchido pelo form (quem lançou) |
| `data_fatura` | date | Igual a `data_transacao` para receita à vista |

**Regras de validação** (já aplicadas pelo `TransactionForm`):
- `valor` deve ser numérico e `> 0` (FR-008).
- `data_transacao` obrigatória (FR-006/FR-007).
- Origem opcional; ausência é estado válido ("Sem origem").

**Filtro da seção**: `valor > 0` AND `NOT (descricao ILIKE '%pagamento de fatura%')` AND `data_transacao` dentro do mês selecionado.

## Entidade: Origem de Receita  →  tabela `origens_receita`

| Campo | Tipo | Uso |
|-------|------|-----|
| `id` | uuid | Referenciada por `transacoes.origem_receita_id` |
| `nome` | text | Exibido como origem da entrada; criável no form |

**Relacionamento**: `origens_receita (1) — (N) transacoes`. Uma entrada referencia no máximo uma origem.

**Regra de exclusão de origem (FR-009b)**: ao remover uma origem, as entradas vinculadas permanecem e ficam com `origem_receita_id = null`. Implementado no banco via FK `ON DELETE SET NULL` (verificar/ajustar no schema).

## Consistência entre telas (FR-012)

Fonte de verdade única: `transacoes`. A seção Receita e o resumo do dashboard leem a mesma tabela, então o total de receita coincide por construção (SC-003) — sem sincronização adicional.
