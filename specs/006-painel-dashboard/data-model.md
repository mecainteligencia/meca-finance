# Data Model: Painel Dashboard (desktop)

**Feature**: 006-painel-dashboard | **Data**: 2026-07-30

## Mudanças no banco

**Nenhuma.** Sem migração, sem tabela nova, sem coluna nova, sem índice novo. A feature é somente leitura sobre o schema atual.

---

## Entidades existentes consumidas

| Tabela | Colunas usadas | Para quê |
|---|---|---|
| `transacoes` | `valor`, `descricao`, `data_fatura`, `data_transacao`, `pago`, `categoria_id`, `metodo_pagamento_id` | Base de todos os totais |
| `categorias` | `id`, `nome`, `prioridade`, `tipo_custo`, `limite_orcamento`, `cor_hex` | Eixos da matriz e metas |
| `metodos_pagamento` | `id`, `nome`, `tipo` | Separar à vista de cartão |
| `contas_agendadas` | `id`, `nome`, `valor_previsto`, `dia_vencimento`, `total_parcelas`, `mes_inicio`, `ativo` | Contas a vencer |
| `pagamentos_mensais` | `conta_id`, `ano`, `mes`, `pago` | Excluir contas já pagas |
| `configuracoes` | `chave`, `valor` (chave `analise_mensal_AAAA_MM`) | Ler análise já gerada |

As duas dimensões da matriz saem de `categorias`: `prioridade` (`essencial` \| `importante` \| `superfluo`, default `importante`) e `tipo_custo` (`fixo` \| `variavel`). Ambas já existem em `src/types/index.ts`, junto da constante `PRIORIDADES` com rótulo e cor de cada uma.

---

## Modelos derivados (só em memória)

Tipos novos, declarados e exportados por **`src/lib/painel.ts`** — não por `src/types/index.ts`, que é compartilhado por todas as telas e não pode ser tocado (research §R12). Nada disso é persistido.

`TipoCusto`, `Prioridade`, `Categoria`, `Transacao` e a constante `PRIORIDADES` continuam vindo de `src/types/index.ts`, apenas por importação.

### `CelulaMatriz`

Uma das seis interseções da grade.

| Campo | Tipo | Regra |
|---|---|---|
| `tipoCusto` | `TipoCusto` | `fixo` ou `variavel` |
| `prioridade` | `Prioridade` | `essencial`, `importante` ou `superfluo` |
| `valor` | `number` | Soma positiva dos gastos que caem na célula |
| `percentual` | `number` | Inteiro, fatia do total de gastos do mês, já ajustado pelo maior resto |
| `categorias` | `{ nome: string; valor: number }[]` | Categorias da célula, ordenadas por valor desc |

### `MatrizPrioridade`

| Campo | Tipo | Regra |
|---|---|---|
| `celulas` | `CelulaMatriz[]` | Sempre 6 posições, mesmo com valor zero — a grade nunca muda de forma |
| `porTipoCusto` | `{ tipoCusto; valor; percentual }[]` | Subtotais de linha, calculados dos valores |
| `porPrioridade` | `{ prioridade; valor; percentual }[]` | Subtotais de coluna, calculados dos valores |
| `naoClassificado` | `{ valor; percentual }` | Gastos sem categoria; `valor` zero no caso normal |
| `total` | `number` | Total de gastos do mês — o denominador único de todos os percentuais |

**Invariantes** (viram teste):

- `soma(celulas.valor) + naoClassificado.valor === total`
- `soma(porTipoCusto.valor) === soma(porPrioridade.valor) === soma(celulas.valor)`
- `soma(celulas.percentual) + naoClassificado.percentual === 100`, quando `total > 0`
- `soma(porTipoCusto.percentual) + naoClassificado.percentual === 100`, idem para `porPrioridade`
- `total === 0` → todos os percentuais são `0` e o card renderiza estado vazio

### `RitmoMes` — FORA DESTA ENTREGA

| Campo | Tipo | Regra |
|---|---|---|
| `acumuladoAtual` | `number` | Gastos do mês corrente até hoje, por `data_transacao` |
| `acumuladoAnterior` | `number` | Gastos do mês anterior até o mesmo dia, com clamp no último dia do mês |
| `diaCorte` | `number` | Dia usado no corte, após o clamp |
| `variacao` | `number \| null` | `(atual − anterior) / anterior`; `null` quando `anterior === 0` |

### `ContaAVencer` — FORA DESTA ENTREGA

| Campo | Tipo | Regra |
|---|---|---|
| `id` | `string` | |
| `nome` | `string` | |
| `valor` | `number \| null` | `valor_previsto` pode ser nulo |
| `dia` | `number` | Dia do vencimento, já com clamp no último dia do mês |
| `status` | `'atrasado' \| 'hoje' \| 'proximo'` | Deriva da diferença para o dia atual |

### `FaturaAberta` — FORA DESTA ENTREGA

| Campo | Tipo | Regra |
|---|---|---|
| `metodoId` | `string` | |
| `nome` | `string` | |
| `valor` | `number` | Soma dos gastos não pagos do cartão no mês |

---

## Regras de classificação

Aplicadas antes de qualquer soma, e válidas para matriz, resumo e faturas:

1. **Só despesas**: `valor < 0`. Receitas ficam fora de todos os totais de gasto.
2. **Fora pagamento de fatura**: transações cuja descrição contém "pagamento de fatura" são movimento interno. Incluí-las contaria o gasto do cartão duas vezes (FR-009). Mesmo critério de `isPagamentoFatura` já usado em `src/app/dashboard/page.tsx`.
3. **Célula da matriz**: pela categoria da transação — `tipo_custo` define a linha, `prioridade` define a coluna. Vale para gasto à vista e de cartão indistintamente (FR-010).
4. **Sem categoria**: vai para `naoClassificado`, que entra no `total` mas em nenhuma célula (FR-011).
5. **Valor**: sempre somado em módulo, já que despesas são negativas na base.

---

## Consultas

**Uma leitura.** Pelo cliente Supabase autenticado, como nas demais telas.

```text
transacoes
  select  *, categorias(*)
  where   data_fatura entre o dia 1 e o último dia do mês corrente
```

O join com `categorias` traz `prioridade`, `tipo_custo` e `nome` — os três campos que a matriz precisa. Não há consulta separada em `categorias`: células sem gasto são renderizadas com valor zero de qualquer forma, então a lista completa de categorias não é necessária.

`metodos_pagamento` também sai da consulta: a matriz classifica pela categoria, e gasto à vista e de cartão entram indistintamente (FR-010).

### Consultas fora desta entrega

Voltam com US2 e US3: mês anterior (comparativo do resumo), `data_transacao` (ritmo), `contas_agendadas` + `pagamentos_mensais` (contas a vencer) e `configuracoes` (cache da análise de IA).
