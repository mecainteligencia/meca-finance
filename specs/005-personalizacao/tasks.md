# Tasks: Personalização do Sistema (Nome e Logo)

**Input**: Design documents from `/specs/005-personalizacao/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md

**Tests**: Não solicitados na spec e o projeto não tem framework de testes configurado (ver Technical Context em plan.md) — verificação é manual via `quickstart.md`. Nenhuma task de teste automatizado é gerada.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Pode rodar em paralelo (arquivos diferentes, sem dependência)
- **[Story]**: US1 (nomes) ou US2 (logo)

## Path Conventions

Projeto único Next.js App Router — paths conforme `plan.md` § Project Structure.

---

## Phase 1: Setup

Nenhuma dependência nova, nenhuma tabela nova (`configuracoes` já existe). Nada a inicializar.

- [X] T001 Confirmar em `src/components/Layout/Sidebar.tsx` as linhas exatas dos `<span>` "Pessoa 1" (~L59) e "Pessoa 2" (~L62), e confirmar via `grep -c "Pessoa 1" src/components/Layout/MobileNav.tsx` que retorna `0` (não editar esse arquivo)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Base de dados/tipos e o esqueleto de UI compartilhados por US1 e US2

**⚠️ CRITICAL**: Nenhuma user story começa antes desta fase

- [X] T002 Adicionar `interface GeneralConfig { nomeSistema: string; nomePessoa1: string; nomePessoa2: string; iconeAppBase64: string; }` em `src/lib/config.ts`
- [X] T003 Adicionar `getGeneralConfig()` em `src/lib/config.ts` (server-side, via `supabaseAdmin`, mesmo padrão de `getAIConfig()` no mesmo arquivo), buscando as chaves `nome_sistema`, `nome_pessoa_1`, `nome_pessoa_2`, `icone_app_base64` com defaults `'Financeiro'` / `'Pessoa 1'` / `'Pessoa 2'` / `''`
- [X] T004 Criar `src/components/Gerenciar/PersonalizacaoForm.tsx` (client component) com o esqueleto do formulário — estado local, `useEffect` inicial que faz `supabase.from('configuracoes').select(...)` (client anon, mesmo padrão de `AIConfigForm.tsx:91`) para os 4 campos, sem os inputs específicos ainda (adicionados em US1/US2)
- [X] T005 [P] Registrar a aba `{ id: 'personalizacao', label: 'Personalização', icon: Brush }` no array `abas` de `src/app/configuracoes/page.tsx` e renderizar `<PersonalizacaoForm />` quando `aba === 'personalizacao'`
- [X] T006 [P] Em `src/components/Layout/Sidebar.tsx`, adicionar `useState` com os defaults (`'Financeiro'`/`'Pessoa 1'`/`'Pessoa 2'`/`''`) e um `useEffect` que busca as mesmas 4 chaves em `configuracoes` via client anon, sem alterar ainda o JSX de renderização dos nomes

**Checkpoint**: Base pronta — aba existe, form existe (vazio de inputs), Sidebar já busca config mas ainda renderiza os textos fixos

---

## Phase 3: User Story 1 - Customizar nome do sistema e nomes exibidos (Priority: P1) 🎯 MVP

**Goal**: Usuário edita nome do sistema e os dois nomes de exibição, salva, e vê refletido na Sidebar

**Independent Test**: Alterar os dois nomes na aba Personalização, salvar, verificar que a Sidebar exibe os novos nomes (com o segundo mantendo o destaque verde) e que persiste após reload

### Implementation for User Story 1

- [X] T007 [US1] Em `PersonalizacaoForm.tsx`, adicionar os 3 campos de texto (nome do sistema, nome 1, nome 2) ligados ao estado já buscado em T004
- [X] T008 [US1] Em `PersonalizacaoForm.tsx`, implementar o botão salvar chamando `supabase.from('configuracoes').upsert([...], { onConflict: 'chave' })` para as chaves `nome_sistema`, `nome_pessoa_1`, `nome_pessoa_2` (mesmo padrão de `AIConfigForm.tsx:124`), com validação simples: não enviar upsert de um campo se o valor for string vazia (edge case da spec — não sobrescrever com vazio)
- [X] T009 [US1] Em `PersonalizacaoForm.tsx`, adicionar feedback de sucesso/erro ao salvar (reaproveitando o padrão visual de `AIConfigForm.tsx`, ícones `Check`/`X` já importados de `lucide-react`)
- [X] T010 [US1] Em `Sidebar.tsx`, substituir os textos fixos "Pessoa 1" (~L59) e "Pessoa 2" (~L62) pelo estado `nomePessoa1`/`nomePessoa2` carregado em T006, mantendo o `<span>` do segundo nome com `color: '#B5ED7A'`

**Checkpoint**: US1 completa e testável de forma independente — nomes customizáveis end-to-end, sem envolver upload de imagem

---

## Phase 4: User Story 2 - Customizar o ícone/logo exibido no menu (Priority: P2)

**Goal**: Usuário envia uma imagem, vê preview, salva, e a Sidebar passa a exibir essa imagem no lugar do texto

**Independent Test**: Selecionar uma imagem (incluindo uma foto grande de celular), ver preview, salvar, confirmar que a Sidebar exibe a imagem, e que remover/trocar a imagem funciona conforme esperado

### Implementation for User Story 2

- [X] T011 [US2] Em `PersonalizacaoForm.tsx`, adicionar input de upload de imagem que chama `fileParaBase64()` de `src/lib/imagem.ts` (reuso — sem novo `FileReader`/canvas) e guarda o resultado em estado local, exibindo `<img>` de preview
- [X] T012 [US2] Em `PersonalizacaoForm.tsx`, envolver a chamada a `fileParaBase64()` em try/catch para satisfazer FR-008 (mensagem de erro visível ao usuário se a leitura falhar), sem travar a página
- [X] T013 [US2] Estender o upsert de T008 para incluir a chave `icone_app_base64` quando uma nova imagem tiver sido selecionada
- [X] T014 [US2] Adicionar botão "remover logo" em `PersonalizacaoForm.tsx` que grava `icone_app_base64` como string vazia
- [X] T015 [US2] Em `Sidebar.tsx`, quando `iconeAppBase64` não for vazio, renderizar `<img src={iconeAppBase64} ... />` no lugar dos `<span>` de texto; quando vazio, manter o comportamento de T010

**Checkpoint**: US1 e US2 funcionando de forma independente e combinada

---

## Phase 5: Polish

- [X] T016 [P] Rodar `quickstart.md` passo a passo — **parcial**: `npm run dev` iniciado e a rota `/configuracoes` responde 200 sem erro de servidor; favicon/manifest/PWA confirmados intocados (nenhum arquivo tocado). O passeio autenticado pelos campos (editar nomes, upload de imagem, ver preview) **não foi verificado por mim** — exige login real e clique em navegador, que não tenho neste ambiente. Recomendo você validar manualmente antes de considerar a feature fechada.
- [X] T017 `npm run lint` sobre os arquivos alterados — **nota**: projeto não tem ESLint configurado (`next lint` pediria para criar do zero); verificado com `tsc --noEmit` (limpo) e `npm run build` (build de produção completo, sem erros) no lugar

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: sem dependências
- **Foundational (Phase 2)**: depende de Setup — bloqueia todas as user stories
- **US1 (Phase 3)**: depende só de Foundational
- **US2 (Phase 4)**: depende só de Foundational (não depende de US1 — pode ser feita antes, mas a ordem de prioridade da spec é P1 antes de P2)
- **Polish (Phase 5)**: depende de US1 e US2 (ou das que forem entregues)

### Parallel Opportunities

- T005 e T006 podem rodar em paralelo (arquivos diferentes) depois de T002-T004
- Dentro de US1 e US2, a maioria das tasks toca o mesmo arquivo (`PersonalizacaoForm.tsx` ou `Sidebar.tsx`) em sequência — poucas oportunidades de paralelismo real além do já marcado

---

## Implementation Strategy

### MVP First

1. Phase 1 + Phase 2 (Setup + Foundational)
2. Phase 3 (US1) — parar e validar: nomes customizáveis já é entregável sozinho
3. Deploy/demo se for o caso

### Incremental Delivery

1. Foundation pronta
2. US1 → validar independentemente → entregar (MVP)
3. US2 → validar independentemente → entregar
4. Polish
