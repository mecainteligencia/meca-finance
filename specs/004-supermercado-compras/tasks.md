---
description: "Task list for Aba de Controle de Compras de Supermercado"
---

# Tasks: Aba de Controle de Compras de Supermercado

**Input**: Design documents from `/specs/004-supermercado-compras/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/parse-nfce.md, quickstart.md

**Tests**: O projeto não possui suíte de testes automatizada (apenas `next lint`). Nenhuma tarefa de teste automatizado é gerada; a validação é manual via quickstart.md.

**Organization**: Tarefas agrupadas por user story para implementação e teste independentes.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Pode rodar em paralelo (arquivos diferentes, sem dependência pendente)
- **[Story]**: US1, US2, US3

## Path Conventions

Web app Next.js (App Router): páginas e rotas em `src/app/`, componentes em `src/components/`, helpers em `src/lib/`, tipos em `src/types/`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Estrutura base da feature e navegação

- [X] T001 [P] Adicionar tipos `ComprasProduto`, `Compra`, `CompraItem`, `CompraApelido` (e o tipo de resposta do parse) em `src/types/index.ts`, conforme `data-model.md` e `contracts/parse-nfce.md`
- [X] T002 [P] Adicionar item "Compras" (ícone `ShoppingCart` do `lucide-react`, href `/compras`) em `src/components/Layout/Sidebar.tsx`
- [X] T003 [P] Adicionar item "Compras" em `src/components/Layout/MobileNav.tsx`
- [X] T004 Criar a página `src/app/compras/page.tsx` (client, `'use client'`) envolvida em `AppLayout`, com esqueleto de carregamento e `AuthGuard` no padrão das demais páginas

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Banco de dados e camada de acesso compartilhada por todas as stories

- [X] T005 Migração Supabase: tabela `compras_produtos` (`id`, `nome`, `precisa_comprar`, `ativo`, `created_at`) com índice único por nome normalizado — JÁ APLICADO
- [X] T006 Migração Supabase: tabelas `compras`, `compras_itens`, `compras_apelidos` com FKs e índices — JÁ APLICADO
- [X] T007 Seed dos 35 produtos iniciais em `compras_produtos` (todos desmarcados) — JÁ APLICADO
- [X] T008 RLS habilitado nas 4 tabelas de compras com política `FOR ALL TO authenticated` — JÁ APLICADO
- [X] T009 Criar `src/lib/compras.ts` com o cliente de dados (Supabase anon) e as funções base: `listarProdutos()` (só `ativo=true`, ordenado por nome) e mapeamento de tipos. Base para as demais stories.

**Checkpoint**: Banco pronto; `src/lib/compras.ts` expõe leitura da lista. Stories podem começar.

---

## Phase 3: User Story 1 - Montar e usar a lista de compras (Priority: P1) 🎯 MVP

**Goal**: Lista de produtos marcável (marcado = precisa comprar), compartilhada, persistente.

**Independent Test**: Adicionar produto, marcar/desmarcar, remover; recarregar e ver que persiste (quickstart §1).

- [X] T010 [US1] Em `src/lib/compras.ts`, adicionar `adicionarProduto(nome)` (com checagem de duplicado por nome normalizado), `toggleComprar(id, precisa)`, `renomearProduto(id, nome)` e `inativarProduto(id)` (soft delete via `ativo=false`)
- [X] T011 [US1] Criar `src/components/Compras/ListaProdutos.tsx`: renderiza os produtos com checkbox (marcado = precisa comprar), campo para adicionar produto, e ações renomear e "Remover da lista" (arquivar, soft delete); sem emojis, só nomes
- [X] T012 [US1] Ligar `ListaProdutos` na página `src/app/compras/page.tsx` (carregar via `listarProdutos`, atualização otimista no toggle, estado de loading/vazio)

**Checkpoint**: US1 funciona de ponta a ponta — MVP entregável.

---

## Phase 4: User Story 3 - Registrar compra por cupom fiscal (Priority: P2)

**Goal**: Registrar compra a partir do link da NFC-e; IA extrai itens e sugere produtos; usuário confere e confirma; associações são aprendidas.

**Independent Test**: Colar link da NFC-e, conferir/ajustar itens, confirmar; histórico e último valor atualizam; reenvio do mesmo cupom não duplica (quickstart §3). Nota: implementada antes da US2 porque alimenta o histórico que a US2 exibe.

- [X] T013 [US3] Criar a rota `src/app/api/compras/parse-nfce/route.ts` conforme `contracts/parse-nfce.md`: `requireAuth`, validar `url`, `fetch` server-side da página da SEFAZ (com timeout), extrair itens via IA (`getAIConfig`/`buildAIHeaders`, padrão de `read-image/route.ts`) retornando `data`, `chave_nfe`, `total`, `itens[]` com `produto_id_sugerido`
- [X] T014 [US3] Em `src/lib/compras.ts`, adicionar `aplicarApelidos(itens)` (casa `nome_cupom` normalizado com `compras_apelidos` antes/depois da IA) e `salvarCompra(compra, itens)` que insere `compras` + `compras_itens`, cria produtos novos escolhidos, e faz upsert em `compras_apelidos` (aprendizado). Idempotência por `chave_nfe`
- [X] T015 [US3] Criar `src/components/Compras/ConferenciaItens.tsx`: tabela de itens (nome do cupom, valor, quantidade) com produto sugerido; para item sem sugestão, campo para escolher produto existente ou adicionar novo; destacar baixa confiança
- [X] T016 [US3] Criar `src/components/Compras/RegistrarCompraModal.tsx`: entrada do link/QR da NFC-e, estado "processando" (não trava a UI), chama `parse-nfce`, renderiza `ConferenciaItens`, confirma via `salvarCompra`; tratar erros (502/503/500) com mensagem amigável
- [X] T017 [US3] Adicionar suporte a registro manual (FR-012/FR-015) no `RegistrarCompraModal`: formulário produto+valor+data quando não houver cupom, gravando com `origem='manual'`
- [X] T018 [US3] Integrar o botão "Registrar compra" e o modal na página `src/app/compras/page.tsx`; recarregar a lista após confirmação

**Checkpoint**: Compras entram no histórico; base para a US2 exibir valores.

---

## Phase 5: User Story 2 - Último valor e histórico por mês (Priority: P2)

**Goal**: Exibir último valor ao lado de cada produto e histórico agrupado por mês, mais total mensal.

**Independent Test**: Com compras registradas, ver último valor por produto e histórico por mês; produto sem compra mostra "sem histórico" (quickstart §2).

- [X] T019 [US2] Em `src/lib/compras.ts`, adicionar `ultimoValorPorProduto()` (item mais recente por `compras.data desc, created_at desc`), `historicoProduto(produtoId)` (itens agrupados por mês, com lista de compras — data + valor — e subtotal por mês) e `totalMensal(ano, mes)`
- [X] T020 [US2] Atualizar `src/components/Compras/ListaProdutos.tsx` para exibir o último valor e a data ao lado de cada produto, ou "sem histórico" quando não houver compras
- [X] T021 [US2] Criar `src/components/Compras/HistoricoProduto.tsx`: painel/modal com o histórico do produto por mês, listando cada compra (data + valor) e o subtotal do mês (usar `date-fns`/`formatarMoeda`)
- [X] T022 [US2] Exibir o total mensal de supermercado na página `src/app/compras/page.tsx` (seletor de mês opcional, no padrão de `MonthSelector` se aplicável)

**Checkpoint**: Todas as user stories completas.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T023 [P] Verificar responsividade (desktop/mobile) e dark mode da aba, no padrão visual do app
- [X] T024 [P] Validação estática: ESLint não está configurado no repo (`next lint` pede setup interativo). Em vez disso, `npx tsc --noEmit` passou sem erros e `npm run build` gerou todas as 25 rotas (incl. `/compras` e `/api/compras/parse-nfce`).
- [ ] T025 Validação manual de ponta a ponta seguindo `quickstart.md` (US1, US2, US3 e fallback manual), incluindo a checagem de isolamento (nenhuma transação nova em Dashboard/Receitas — FR-013). PENDENTE — requer app rodando, login e um link real de NFC-e.

---

## Dependencies & Execution Order

- **Setup (T001–T004)**: T001–T003 em paralelo; T004 depois (usa a rota `/compras`).
- **Foundational (T005–T009)**: T005–T008 já aplicados; T009 antes de qualquer story.
- **US1 (T010–T012)**: depende de T009. É o MVP.
- **US3 (T013–T018)**: depende de T009. T013 e T014 podem andar em paralelo; T015→T016→T018 em sequência; T017 junto de T016.
- **US2 (T019–T022)**: depende de T009 e de haver dados (US3 ou registro manual). T020 edita o mesmo arquivo de T011 (US1) — não paralelizar com T011.
- **Polish (T023–T025)**: após as stories.

## Parallel Opportunities

- T001, T002, T003 (arquivos distintos).
- Dentro da US3: T013 (rota) e T014 (helpers de gravação) em paralelo.
- T023 e T024 em paralelo no polish.

## Implementation Strategy

- **MVP**: Setup + Foundational + US1 (lista marcável). Entregável sozinho.
- **Incremento 2**: US3 (registro por NFC-e + manual) para alimentar o histórico.
- **Incremento 3**: US2 (último valor + histórico por mês + total mensal).

## Task Count

- Total: 25 tarefas (4 já concluídas na fase Foundational: T005–T008).
- US1: 3 · US3: 6 · US2: 4 · Setup: 4 · Foundational: 5 · Polish: 3.
