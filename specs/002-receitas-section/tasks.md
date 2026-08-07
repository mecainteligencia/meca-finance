# Tasks: Seção Receita

**Input**: Design documents from `/specs/002-receitas-section/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/data-access.md, quickstart.md

**Tests**: Nenhum teste automatizado solicitado (o projeto não possui framework de testes). Verificação é manual via `quickstart.md`.

**Organization**: Tarefas agrupadas por user story (US1, US2, US3) para implementação e teste independentes.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Pode rodar em paralelo (arquivos diferentes, sem dependências pendentes)
- **[Story]**: User story a que a tarefa pertence (US1, US2, US3)
- Caminhos de arquivo exatos incluídos nas descrições

## Path Conventions

Single-project Next.js App Router: código em `src/` na raiz do repositório.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Preparar a estrutura da nova rota.

- [X] T001 Criar a pasta da rota `src/app/receitas/` para a nova página da Seção Receita

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Página base e carregamento de dados dos quais todas as user stories dependem. MUST completar antes das Phases 3+.

- [X] T002 Criar `src/app/receitas/page.tsx` com o shell da página: `'use client'`, `AppLayout`, cabeçalho "Receitas", estado `filtro` (`useState(mesAtual)`) e `MonthSelector` — espelhando o padrão de `src/app/dashboard/page.tsx`
- [X] T003 Em `src/app/receitas/page.tsx`, carregar `origens_receita`, `categorias` e `metodos` via `supabase` num `useEffect` (mesmo padrão de `dashboard/page.tsx:94-104`) para alimentar o formulário reutilizado
- [X] T004 Em `src/app/receitas/page.tsx`, implementar `fetchReceitas(filtro)`: query `supabase.from('transacoes').select('*, origens_receita(*)').gt('valor', 0).gte('data_transacao', inicio).lte('data_transacao', fim).order('data_transacao', { ascending: false })` usando `buildRange`, e filtrar em memória `!isPagamentoFatura(t)` (reusar helper de `dashboard/page.tsx`)
- [X] T005 [P] Adicionar item de navegação "Receitas" (rota `/receitas`, ícone lucide, ex.: `TrendingUp`/`Wallet`) em `src/components/Layout/Sidebar.tsx`
- [X] T006 [P] Adicionar item de navegação "Receitas" em `src/components/Layout/MobileNav.tsx`

**Checkpoint**: A rota `/receitas` abre, mostra o seletor de mês e a navegação leva até ela.

---

## Phase 3: User Story 1 - Visualizar todas as entradas de receita (Priority: P1) 🎯 MVP

**Goal**: Listar, em um só lugar, todas as entradas de receita do mês com descrição, valor, origem e data, mais o total.

**Independent Test**: Cadastrar receitas por qualquer meio, abrir `/receitas` e confirmar que aparecem com os campos corretos e o total do mês, reagindo à troca de mês.

- [X] T007 [US1] Em `src/app/receitas/page.tsx`, renderizar a lista das entradas retornadas por `fetchReceitas`, exibindo por linha: descrição, valor (formatado com `formatarMoeda`), origem (`t.origens_receita?.nome`) e data (`t.data_transacao`) — reaproveitando classes/tema dos cards do dashboard
- [X] T008 [US1] Calcular e exibir o total de receita do mês (soma de `t.valor` da lista filtrada) no topo da seção
- [X] T009 [US1] Adicionar estado de carregamento e estado vazio (mensagem + total zero) quando não houver entradas no mês (FR-013), espelhando o padrão de vazio do dashboard
- [X] T010 [US1] Recarregar lista e total ao mudar `filtro` via `MonthSelector` (`useEffect` dependente de `filtro`), sem reload de página (FR-014)
- [X] T011 [US1] Renderizar o rótulo "Sem origem" quando `t.origem_receita_id` for nulo (FR-009a — apenas o rótulo; a ação de atribuir vem na US3)

**Checkpoint**: US1 entregue e testável de forma independente — MVP funcional.

---

## Phase 4: User Story 2 - Adicionar uma entrada de receita com sua data (Priority: P1)

**Goal**: Registrar nova entrada (descrição, valor, origem, data) sem sair da seção.

**Independent Test**: Na `/receitas`, adicionar uma entrada preenchendo valor, origem e data; confirmar que aparece na lista e é contabilizada no mês da data informada.

- [X] T012 [US2] Em `src/app/receitas/page.tsx`, adicionar estado `modalAberto` e botão "Nova Receita" no cabeçalho, e integrar `TransactionModal` passando `categorias`, `metodos`, `origens`, `filtroMes={filtro}` e `onSalvo` que rechama `fetchReceitas`
- [X] T013 [US2] [P] (Enhancement opcional) Adicionar prop opcional `tipoInicial?: 'despesa' | 'receita'` a `src/components/TransactionForm/TransactionForm.tsx` (default `'despesa'`) e usá-la no `useState(tipoValor)`; propagar por `src/components/TransactionForm/TransactionModal.tsx` e passar `tipoInicial="receita"` a partir de `/receitas`
- [X] T014 [US2] Verificar (manual, via quickstart) que salvar com data de outro mês atribui a entrada ao mês da data (FR-006) e que faltando valor/data o form bloqueia (FR-007/FR-008) — comportamento já existente no form, apenas confirmar no fluxo da seção

**Checkpoint**: US1 + US2 — usuário vê e adiciona receitas com data pela seção.

---

## Phase 5: User Story 3 - Editar ou remover uma entrada (Priority: P2)

**Goal**: Corrigir ou excluir entradas direto na seção, mantendo dados e totais precisos.

**Independent Test**: Editar valor/data de uma entrada e excluir outra; confirmar reflexo na lista e no total.

- [X] T015 [US3] Em `src/app/receitas/page.tsx`, adicionar estado `transacaoEditar` e acionar a edição (clicar na linha ou botão de editar) abrindo o `TransactionModal` com `transacaoEditar`, limpando o estado ao fechar (padrão de `dashboard/page.tsx:404-413`)
- [X] T016 [US3] Implementar exclusão: `confirm()` + `supabase.from('transacoes').delete().eq('id', id)` seguido de `fetchReceitas` (padrão de `dashboard/page.tsx:182-186`)
- [X] T017 [US3] Tornar o rótulo "Sem origem" (T011) um botão que abre o `TransactionModal` em edição daquela entrada, para o usuário informar a origem (FR-009a)

**Checkpoint**: CRUD completo de receitas na seção.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Consistência, dados e verificação final.

- [X] T018 Verificar no Supabase que a FK `transacoes.origem_receita_id → origens_receita` é `ON DELETE SET NULL`; se não for, aplicar migração mínima para garantir FR-009b (entradas sobrevivem e viram "Sem origem")
- [X] T019 Executar o roteiro de `specs/002-receitas-section/quickstart.md`, confirmando em especial que o total da seção bate com "Receitas" do resumo do dashboard para o mesmo mês (SC-003) e a consistência após CRUD (FR-012)
- [X] T020 [P] Revisar responsividade e dark mode da página `src/app/receitas/page.tsx` espelhando as classes já usadas no dashboard/cards

---

## Dependencies & Execution Order

- **Setup (T001)** → **Foundational (T002–T006)** → **User Stories** → **Polish**
- Dentro de Foundational: T002 → T003 → T004 (mesmo arquivo, sequenciais); T005 e T006 são `[P]` (arquivos distintos).
- **US1 (T007–T011)** depende de T002–T004. É o MVP.
- **US2 (T012–T014)** depende do shell (T002–T003) e da lista para recarregar (T007). T013 é `[P]` (edita arquivos do form, independente da page).
- **US3 (T015–T017)** depende de US2 (reusa o mesmo `TransactionModal` já integrado). T017 depende de T011 (rótulo) + T015 (edição).
- **Polish (T018–T020)** por último; T018 é independente (banco) e pode iniciar a qualquer momento.

## Parallel Opportunities

- T005 e T006 (itens de navegação) em paralelo.
- T013 (prop no form) em paralelo com as tarefas de US1, pois toca arquivos diferentes.
- T018 (verificação de FK) em paralelo com o desenvolvimento de UI.

## Implementation Strategy

- **MVP = Phase 1 + Phase 2 + Phase 3 (US1)**: já entrega a visão consolidada de receitas pedida como valor central.
- **Incremento 2 = US2**: cadastro com data pela própria seção.
- **Incremento 3 = US3 + Polish**: edição/exclusão, ação de "Sem origem" e verificações de consistência.

---

## Summary

- **Total de tarefas**: 20 (T001–T020)
- **Por fase**: Setup 1 · Foundational 5 · US1 5 · US2 3 · US3 3 · Polish 3
- **Paralelizáveis**: T005, T006, T013, T018, T020
- **MVP sugerido**: T001–T011 (Setup + Foundational + US1)
