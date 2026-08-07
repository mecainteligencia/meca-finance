---
description: "Task list for Aba de Chat com IA (Assistente Financeiro)"
---

# Tasks: Aba de Chat com IA (Assistente Financeiro)

**Input**: Design documents from `/specs/003-chat-ia/`
**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/)

**Tests**: NÃO incluídos — o repositório não possui framework de teste configurado (decisão em plan.md). Validação via [quickstart.md](./quickstart.md) + `npx tsc --noEmit` + `npm run lint`.

**Organization**: tarefas agrupadas por user story, em ordem de prioridade (US1 P1 → US2 P2 → US3 P2 → US4 P3).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: pode rodar em paralelo (arquivos diferentes, sem dependência pendente)
- **[Story]**: user story a que pertence (US1–US4)

## Path Conventions

Next.js App Router single-project: `src/app/*`, `src/components/*`, `src/lib/*`, `src/types/*`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: tipos e navegação — pré-requisitos leves e paralelos.

- [X] T001 [P] Adicionar tipos de chat (`MensagemChat`, `PropostaTransacao`, `PropostaLote`, `ItemLote`, e estados) em [src/types/index.ts](../../src/types/index.ts), conforme [data-model.md](./data-model.md)
- [X] T002 [P] Adicionar link "Chat" (ícone `MessageCircle` do lucide-react, `href: '/chat'`) ao array de links em [src/components/Layout/Sidebar.tsx](../../src/components/Layout/Sidebar.tsx)
- [X] T003 [P] Adicionar o mesmo link "Chat" em [src/components/Layout/MobileNav.tsx](../../src/components/Layout/MobileNav.tsx)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: casca da aba + estado de conversa em memória + composição de mensagens. Bloqueia todas as user stories.

- [X] T004 Criar a página `src/app/chat/page.tsx` carregando o contexto do mês selecionado (resumo, transações, `categorias`, `metodos`, `origens`) reaproveitando os loaders já usados no dashboard, e renderizando `<ChatView>` (FR-001). **Membros**: usar a constante `nomes` já existente em `TransactionForm.tsx` — centralizá-la em `src/lib/config.ts` (ou `src/types/index.ts`) e importar nos dois lugares; **não** é lista de banco (correção I1 do analyze)
- [X] T005 Criar container `src/components/Chat/ChatView.tsx` com estado de mensagens em memória (`useState`, sem persistência — FR-019), render da lista, indicador de "processando" e não-travamento da UI (FR-020). **Reuso (C1)**: extrair o padrão de lista+scroll+envio de [src/components/Dashboard/AIChatPanel.tsx](../../src/components/Dashboard/AIChatPanel.tsx) (mensagens, `scrollRef`, `enviar`, sugestões, `apiFetch`) para evitar duas implementações divergentes de chat; todas as chamadas às rotas novas usam `apiFetch` (wrapper de auth)
- [X] T006 [P] Criar `src/components/Chat/MessageBubble.tsx` (balão usuário/assistente + slot para cartão de proposta)
- [X] T007 [P] Criar `src/components/Chat/ChatComposer.tsx` (campo de texto + enviar; botão de anexo como placeholder para US2/US3)
- [X] T008 Criar `src/lib/chatActions.ts` (arquivo/base) exportando o shape de gravação alinhado ao `TransactionForm` (campos: `descricao, valor, data_transacao, data_fatura, categoria_id, metodo_pagamento_id, criado_por, origem_receita_id, parcela_*`) — funções preenchidas nas fases seguintes

**Checkpoint**: aba Chat abre, aceita texto e mostra mensagens (sem ação de IA ainda).

---

## Phase 3: User Story 1 - Cadastrar transação por texto (Priority: P1) 🎯 MVP

**Goal**: usuário descreve uma transação em texto; assistente propõe (perguntando campos faltantes), usuário confirma e grava.

**Independent Test**: digitar "gastei 45 no mercado hoje", completar método/membro, confirmar e ver a transação no Dashboard/Despesas do mês.

- [X] T009 [US1] Criar rota `src/app/api/assistant/route.ts` com `requireAuth` + `getAIConfig`/`buildAIHeaders`; classifica a intenção e retorna `{tipo:'resposta'|'proposta_transacao'|'precisa_info', ...}` com parse de JSON tolerante a markdown (reuso da regex de `read-image`), conforme [contracts/assistant.md](./contracts/assistant.md)
- [X] T010 [US1] Na rota assistant, resolver `categoria_id`/`metodo_pagamento_id`/`origem_receita_id` pelo nome contra as listas do contexto, montar `camposFaltando`, resolver datas relativas → `YYYY-MM-DD` e valores BR (FR-003, FR-003a, FR-007, FR-015); nunca inventar valor (→ `precisa_info`)
- [X] T011 [US1] Implementar `inserirTransacao(proposta)` em `src/lib/chatActions.ts`: `supabase.from('transacoes').insert(...)`, com rateio de centavos por parcela igual ao `TransactionForm` (FR-005)
- [X] T012 [US1] Criar `src/components/Chat/PropostaTransacaoCard.tsx`: exibe campos, chips/dropdown para campos faltantes (método/membro/origem), botões **Confirmar**/**Cancelar**, Confirmar desabilitado enquanto `camposFaltando` não vazio (FR-004, FR-003a)
- [X] T013 [US1] Ligar no `ChatView`: enviar texto → `/api/assistant` → renderizar `PropostaTransacaoCard` ou pergunta (`precisa_info`); Confirmar → `inserirTransacao` → mensagem de sucesso; Cancelar/"não" → descarta (FR-004)
- [X] T014 [US1] Suportar ajuste por texto de follow-up ("na verdade foram 54") atualizando a proposta pendente sem duplicar, e confirmação/cancelamento por texto livre além dos botões (FR-006). **Reconhecimento da confirmação (D1)**: quando há proposta pendente, a rota `/api/assistant` classifica a mensagem em `confirmar | cancelar | ajustar` (via `tipo`), em vez de casar palavras fixas no client — o botão continua sendo o caminho primário/inequívoco

**Checkpoint**: MVP entregável — cadastro de transação por chat funciona ponta a ponta.

---

## Phase 4: User Story 2 - Comprovante por imagem (Priority: P2)

**Goal**: anexar imagem de comprovante → assistente extrai e propõe transação.

**Independent Test**: anexar foto de comprovante legível, ver proposta com valor/data extraídos, confirmar e gravar.

- [X] T015 [US2] Habilitar anexo de imagem no `ChatComposer` (input file, conversão para base64, preview e nome do arquivo)
- [X] T016 [US2] Ligar no `ChatView`: envio de imagem → rota EXISTENTE `POST /api/read-image` → mapear `ImageTransactionResult` para `PropostaTransacao` e reutilizar `PropostaTransacaoCard` + `inserirTransacao` (reuso de T011/T012). **(U1)** Resolver `categoria_sugerida`/`metodo_sugerido` (nomes) → IDs e montar `camposFaltando` reutilizando a mesma resolução nome→id de T010
- [X] T017 [US2] Tratar imagem ilegível/não-comprovante e anexo não suportado/grande demais com mensagem clara, preservando a conversa (FR-016, US2 cenário 2/3)

**Checkpoint**: cadastro por imagem funciona reutilizando o cartão e o insert da US1.

---

## Phase 5: User Story 3 - Extrato em lote (Priority: P2)

**Goal**: enviar extrato (imagem/texto/CSV) → resumo de lançamentos com dedup → importar em lote.

**Independent Test**: enviar extrato com vários lançamentos, remover 1 item, confirmar, ver importados/ignorados; reenviar o mesmo extrato e ter 100% ignorados.

- [X] T018 [US3] Criar rota `src/app/api/parse-extrato/route.ts` (`requireAuth` + config de IA) que aceita imagem base64 **ou** texto e retorna `{lancamentos: [...]}`, conforme [contracts/parse-extrato.md](./contracts/parse-extrato.md)
- [X] T019 [US3] Em `src/lib/chatActions.ts`, adicionar dedup do lote: carregar `Set<hash_importacao>` do banco, gerar `fingerprint#ordinal` reutilizando [src/lib/csvImport.ts](../../src/lib/csvImport.ts), marcar `duplicado`; (opcional) refinar suspeitos via `POST /api/detect-duplicates` (FR-010)
- [X] T020 [US3] Implementar `inserirLote(propostas)` em `chatActions.ts`: gravar apenas `!duplicado && !removido` com `hash_importacao` setado; retornar contagem de importados/ignorados (FR-010)
- [X] T021 [US3] Criar `src/components/Chat/PropostaLoteCard.tsx`: lista de itens com quantidade/total/ignorados, remover item individual (recalcula total), botão Confirmar (FR-009, FR-011)
- [X] T022 [US3] Ligar no `ChatView`: extrato por imagem/texto → `/api/parse-extrato` → dedup (T019) → `PropostaLoteCard` → Confirmar → `inserirLote`; caminho CSV reutiliza o parser determinístico de `csvImport.ts` (sem IA); informar importados/ignorados

**Checkpoint**: importação em lote via chat, idempotente por hash.

---

## Phase 6: User Story 4 - Perguntas sobre finanças (Priority: P3)

**Goal**: perguntas em linguagem natural respondidas no chat, coerentes com as telas.

**Independent Test**: perguntar "quanto gastei esse mês?" e conferir com o Dashboard; perguntar período sem dados e receber ausência (não número inventado).

- [ ] T023 [US4] Na rota `/api/assistant`, implementar o ramo `tipo:'resposta'` usando o system prompt de contexto financeiro (reuso do prompt de [src/app/api/chat/route.ts](../../src/app/api/chat/route.ts)); tratar "sem dados no período" e deixar período explícito quando ambíguo (FR-012, FR-013, FR-014). **(C1)** Reaproveitar a montagem de contexto/sugestões já feita em `AIChatPanel.tsx`; `/api/chat` permanece intacto para o painel do dashboard — `/api/assistant` é aditivo
- [ ] T024 [US4] Garantir no `ChatView` a renderização de respostas textuais e a não-fabricação de dados fora do contexto (FR-013), reutilizando o componente de balão/sugestões extraído do `AIChatPanel` (C1)

**Checkpoint**: chat responde perguntas além de cadastrar.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T025 [P] Revisar indicador de "processando" e UI não-bloqueante em todos os fluxos (FR-020)
- [ ] T026 [P] Estados de erro/vazio: IA não configurada (503), falha upstream (502) e preservação da mensagem/anexo do usuário para nova tentativa (FR-016, FR-017)
- [ ] T027 [P] Ajustar layout responsivo desktop + mobile em `ChatView`/cartões/composer (SC-007)
- [ ] T028 Rodar validação do [quickstart.md](./quickstart.md) + `npx tsc --noEmit` + `npm run lint`

---

## Dependencies & Execution Order

- **Setup (T001–T003)** → **Foundational (T004–T008)** → user stories.
- **US1 (T009–T014)** é o MVP; depende de Foundational.
- **US2 (T015–T017)** depende de Foundational + reutiliza `PropostaTransacaoCard`/`inserirTransacao` da US1 (T011–T012).
- **US3 (T018–T022)** depende de Foundational + `csvImport.ts` existente; independente da US1/US2.
- **US4 (T023–T024)** depende de T009 (rota assistant já existente).
- **Polish (T025–T028)** por último.

### Dependency graph (stories)

```text
Setup → Foundational ─┬─→ US1 (MVP) ─┬─→ US2
                      │              └─(reuso card/insert)
                      ├─→ US3
                      └─→ US4 (após T009)
                         → Polish
```

## Parallel Opportunities

- Setup: T001, T002, T003 em paralelo.
- Foundational: T006 e T007 em paralelo após T005.
- Após o MVP (US1), US3 e US4 podem ser tocadas em paralelo por pessoas diferentes (arquivos distintos); US2 reusa artefatos da US1.
- Polish: T025, T026, T027 em paralelo.

## Implementation Strategy

1. **MVP**: Setup + Foundational + US1 → entrega cadastro por chat (maior dor).
2. **Incremento 2**: US2 (imagem) — reuso quase total.
3. **Incremento 3**: US3 (extrato em lote) — reuso do dedup do importador.
4. **Incremento 4**: US4 (perguntas) — extensão da rota assistant.
5. **Polish**: erros/responsividade/validação final.

**Total**: 28 tarefas — Setup 3 · Foundational 5 · US1 6 · US2 3 · US3 5 · US4 2 · Polish 4.
