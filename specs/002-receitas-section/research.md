# Research: Seção Receita

Não havia marcadores `NEEDS CLARIFICATION` na spec (as duas questões abertas foram decididas pelo usuário e viraram FR-009a/FR-009b). Este documento registra as decisões técnicas derivadas do código existente.

## Decisão 1 — O que é uma "entrada de receita"

- **Decisão**: Reutilizar registros da tabela `transacoes` com `valor > 0`, ignorando os que são "pagamento de fatura" (mesma exclusão já feita no dashboard via `isPagamentoFatura`).
- **Rationale**: O `TransactionForm` já grava receita como transação de valor positivo com `origem_receita_id` ([TransactionForm.tsx:157,172](../../src/components/TransactionForm/TransactionForm.tsx#L157)). O `fetchResumo` do dashboard já soma `t.valor > 0` como receita ([dashboard/page.tsx:51-53](../../src/app/dashboard/page.tsx#L51)). Criar tabela/entidade nova duplicaria dados e quebraria a consistência exigida por FR-012.
- **Alternativas consideradas**: (a) Nova tabela `receitas` — rejeitada: duplicação, migração e risco de divergência com o resumo. (b) Flag booleana `is_receita` — rejeitada: o sinal do valor já cumpre esse papel.

## Decisão 2 — Filtro por mês

- **Decisão**: Filtrar a lista da seção pela `data_transacao` dentro do range do mês selecionado.
- **Rationale**: A spec define "a data daquela entrada" como critério de mês (FR-006). Para receitas à vista, o form grava `data_fatura = data_transacao` ([TransactionForm.tsx:158](../../src/components/TransactionForm/TransactionForm.tsx#L158)), então filtrar por `data_transacao` é o significado direto e correto para receita. O helper de range já existe (`buildRange`).
- **Alternativas consideradas**: Filtrar por `data_fatura` (como o dashboard) — funciona hoje porque coincidem, mas `data_transacao` expressa melhor a intenção de receita e evita surpresas.

## Decisão 3 — Adicionar / editar entradas

- **Decisão**: Reutilizar `TransactionModal` + `TransactionForm`, que já oferecem toggle Despesa/Receita, seleção e criação de origem, campo de valor e **campo de data**.
- **Rationale**: Zero código novo de formulário. O campo de data pedido pelo usuário já existe ([TransactionForm.tsx:440-449](../../src/components/TransactionForm/TransactionForm.tsx#L440)). Editar já é suportado via `transacaoEditar`.
- **Enhancement opcional (1 linha)**: adicionar prop opcional `tipoInicial?: 'despesa' | 'receita'` ao form para abrir já em "receita" quando acionado pela seção. Se não implementado, o usuário apenas alterna o toggle — não bloqueia o MVP.

## Decisão 4 — Excluir entradas

- **Decisão**: Reusar o padrão do dashboard: `confirm()` + `supabase.from('transacoes').delete().eq('id', id)` seguido de recarregar ([dashboard/page.tsx:182-186](../../src/app/dashboard/page.tsx#L182)).
- **Rationale**: Consistência de UX e nenhuma abstração nova.

## Decisão 5 — Entrada "Sem origem" (FR-009a)

- **Decisão**: Quando `origem_receita_id` é nulo, renderizar o rótulo "Sem origem" com um botão na própria linha que abre o modal de edição daquela entrada (onde o campo Origem já está disponível).
- **Rationale**: Cumpre "botão direcionando para o valor para informar de qual foi a entrada" reusando o fluxo de edição existente; nenhum novo formulário de atribuição isolada.
- **Alternativas consideradas**: Popover de atribuição rápida inline — rejeitado por ora (YAGNI): o modal de edição já resolve.

## Decisão 6 — Origem removida (FR-009b)

- **Decisão**: Nenhuma ação especial de código é necessária se a FK `transacoes.origem_receita_id → origens_receita` usar `ON DELETE SET NULL`. A entrada permanece e passa a "Sem origem", tratada pela Decisão 5.
- **Ação de verificação**: Conferir no schema a regra de FK; se for `RESTRICT`/`CASCADE`, ajustar para `SET NULL` via migração mínima. (A gestão de origens em si está fora do escopo desta feature.)
