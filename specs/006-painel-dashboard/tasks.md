---

description: "Task list — Painel Dashboard: Matriz de Prioridade"
---

# Tasks: Painel Dashboard (desktop) — Matriz de Prioridade

**Input**: Design documents from `/specs/006-painel-dashboard/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [quickstart.md](./quickstart.md)

**Tests**: Nenhuma task de teste automatizado. O projeto não tem test runner configurado, e a spec não pediu TDD. A verificação é o roteiro manual de [quickstart.md](./quickstart.md), no padrão das features 001–005.

**Escopo**: só US1 (matriz), US4 (atualizar ao voltar o foco) e US5 (acesso restrito ao computador). US2 e US3 saíram do escopo desta entrega.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: pode rodar em paralelo (arquivo diferente, sem dependência)
- **[Story]**: a qual user story a task pertence (US1, US4, US5)

## Aviso sobre paralelismo

Esta feature tem **três arquivos novos e uma linha alterada**. Quase tudo é sequencial, porque as tasks se concentram em dois arquivos (`src/lib/painel.ts` e `MatrizPrioridade.tsx`) e duas tasks no mesmo arquivo nunca são paralelas. Só duas tasks levam `[P]`. Isso não é problema a resolver — é o tamanho real do trabalho.

---

## Phase 1: Setup

**Purpose**: pré-requisito de dados. Não há dependência para instalar, nem configuração para criar.

- [ ] T001 Conferir em **Configurações → Categorias** que existem categorias com as três prioridades (`essencial`, `importante`, `superfluo`) nos dois tipos de custo, classificando as que estiverem no default. Sem isso a matriz sai com uma coluna cheia e cinco células vazias — correto, mas impossível de verificar

**Checkpoint**: dados prontos para a matriz produzir um resultado legível.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: o cálculo puro, sem React e sem Supabase. Bloqueia US1.

**⚠️ CRITICAL**: nenhuma task de US1 começa antes desta fase terminar.

- [ ] T002 Criar `src/lib/painel.ts` com os tipos `CelulaMatriz` e `MatrizPrioridade` conforme [data-model.md](./data-model.md), importando `TipoCusto`, `Prioridade`, `Transacao` e `PRIORIDADES` de `src/types/index.ts`. Os tipos ficam aqui, **não** em `src/types/index.ts` (research §R12)
- [ ] T003 Implementar `isPagamentoFatura(t: Transacao): boolean` em `src/lib/painel.ts` — descrição em minúsculas contendo "pagamento de fatura". Adicionar comentário de cabeçalho apontando que é cópia do helper privado de `src/app/dashboard/page.tsx`, e que os dois precisam mudar juntos
- [ ] T004 Implementar `percentuaisMaiorResto(valores: number[], total: number): number[]` em `src/lib/painel.ts` — percentual exato, arredonda para baixo, distribui os pontos que faltam para 100 entre as maiores partes fracionárias. Retornar zeros quando `total === 0`, sem dividir por zero (research §R5)
- [ ] T005 Implementar `montarMatriz(transacoes: Transacao[]): MatrizPrioridade` em `src/lib/painel.ts`: filtrar `valor < 0`, excluir `isPagamentoFatura`, somar em módulo, agregar nas 6 células por `categorias.tipo_custo` × `categorias.prioridade`, mandar transação sem categoria para `naoClassificado`, calcular subtotais **a partir dos valores** e aplicar `percentuaisMaiorResto` três vezes: no conjunto células+não classificado, nos subtotais de linha+não classificado, e nos de coluna+não classificado
- [ ] T006 Garantir que `montarMatriz` sempre devolve as **6 células**, inclusive as de valor zero, para que a grade não mude de forma entre meses
- [ ] T007 Conferir à mão as invariantes de [data-model.md](./data-model.md) com dados reais de um mês: soma das células + não classificado igual ao total; subtotais de linha e de coluna iguais entre si; percentuais de cada conjunto somando exatamente 100

**Checkpoint**: cálculo correto e verificado, ainda sem nenhuma interface.

---

## Phase 3: User Story 1 — Matriz de prioridade (Priority: P1) 🎯 MVP

**Goal**: ver de uma vez qual parte do gasto do mês é intocável, qual é otimizável e qual dá para cortar já.

**Independent Test**: abrir `/painel` num mês com gastos e conferir que as seis células mostram valor e percentual coerentes, que os subtotais batem com a soma das células e que o total geral corresponde ao total de gastos do mês.

- [ ] T008 [US1] Criar `src/components/Painel/MatrizPrioridade.tsx` recebendo `matriz: MatrizPrioridade` por prop: grade 3×2 com cabeçalhos de coluna (ESSENCIAL / IMPORTANTE / SUPÉRFLUO) e de linha (FIXO / VARIÁVEL). Componente puro, sem consulta própria
- [ ] T009 [US1] Criar `src/app/painel/page.tsx` como client component dentro de `AppLayout`: consulta única em `transacoes` com join `categorias(*)` recortada por `data_fatura` no mês corrente, passando o resultado por `montarMatriz` para `MatrizPrioridade`. Incluir estado de carregamento
- [ ] T010 [US1] Preencher cada célula em `MatrizPrioridade.tsx` com valor em reais (`formatarMoeda` de `src/lib/dateUtils.ts`), percentual e as 2–3 categorias de maior peso da célula
- [ ] T011 [US1] Adicionar os subtotais marginais em `MatrizPrioridade.tsx`: coluna à direita (linhas), linha abaixo (colunas) e total geral no canto, cada um com valor e percentual
- [ ] T012 [US1] Adicionar o indicador principal no topo do card em `MatrizPrioridade.tsx`: total da coluna supérfluo em destaque tipográfico sobre os demais números
- [ ] T013 [US1] Aplicar em `MatrizPrioridade.tsx` intensidade de fundo proporcional ao percentual de cada célula, de modo que a maior concentração seja localizável sem ler os números. Conferir legibilidade nos temas claro e escuro
- [ ] T014 [US1] Renderizar em `MatrizPrioridade.tsx` a linha "Não classificado" abaixo da grade, com valor e percentual, **apenas** quando `naoClassificado.valor > 0`
- [ ] T015 [US1] Tratar em `MatrizPrioridade.tsx` o estado vazio: quando `total === 0`, exibir "Nenhum gasto lançado em {mês}" no lugar da grade, sem calcular percentual
- [ ] T016 [US1] Implementar o destaque por clique em `MatrizPrioridade.tsx`: `useState` com a coordenada da célula selecionada (`'fixo:superfluo'` ou `null`), alternando no clique. Célula selecionada em opacidade cheia, as outras cinco a ~40%. Subtotais e total geral **não** atenuam. Células com valor renderizam como `<button>` com `aria-pressed`; células zeradas como `<div>` inerte, fora da ordem de foco

**Checkpoint**: a matriz funciona e entrega valor sozinha. É o MVP — dá para parar aqui e usar.

---

## Phase 4: User Story 5 — Acesso restrito ao computador (Priority: P4)

**Goal**: o painel só aparece e só abre no computador.

**Independent Test**: abrir o app numa janela estreita e confirmar que o item não existe em nenhum ponto do menu; acessar `/painel` direto pelo celular e ver a orientação para abrir no computador.

- [ ] T017 [US5] Envolver o conteúdo de `src/app/painel/page.tsx` em dois blocos irmãos: `hidden lg:block` com o painel e `lg:hidden` com uma mensagem curta orientando abrir no computador. Puro CSS, sem detecção de user-agent e sem medir largura em `useEffect` — evita descompasso de hidratação (research §R7)
- [ ] T018 [US5] Adicionar uma linha ao array `links` de `src/components/Layout/Sidebar.tsx` apontando para `/painel`, com ícone do `lucide-react` e rótulo "Dashboard". **Única alteração em arquivo existente da feature** — item novo no array, sem tocar em nenhuma linha existente
- [ ] T019 [US5] Confirmar que **nada** foi adicionado a `src/components/Layout/MobileNav.tsx`, nem em `esquerda`, `direita` ou `maisLinks`. É o que cumpre FR-024, e cumprir significa não fazer nada

**Checkpoint**: painel acessível pelo menu no desktop e inalcançável no celular.

---

## Phase 5: User Story 4 — Atualizar ao voltar o foco (Priority: P4)

**Goal**: o painel deixado aberto o dia todo mostra dados atuais quando a aba volta a receber foco.

**Independent Test**: deixar o painel aberto, lançar uma transação em outra aba, voltar o foco e ver os valores atualizarem sem recarregar a página.

- [ ] T020 [US4] Adicionar em `src/app/painel/page.tsx` um `useEffect` com listener de `visibilitychange` que refaz a consulta quando `document.visibilityState === 'visible'`, **sem** levantar o estado de carregamento — os valores anteriores permanecem na tela até os novos chegarem (FR-028). Remover o listener no cleanup
- [ ] T021 [US4] Confirmar que o destaque de célula selecionado sobrevive à atualização, já que a seleção é presa à coordenada e não aos dados

**Checkpoint**: painel confiável para ficar aberto.

---

## Phase 6: Polish & Verificação

- [ ] T022 [P] Percorrer o roteiro completo de [quickstart.md](./quickstart.md), seções 1 a 5
- [ ] T023 [P] Rodar `npm run lint`
- [ ] T024 Rodar `npm run build` — com o sandbox desabilitado e **sem** o `npm run dev` ativo, senão o cache `.next` corrompe
- [ ] T025 Conferir com `git status` que só há arquivos novos, mais `Sidebar.tsx`; e com `git diff src/components/Layout/Sidebar.tsx` que há **uma linha adicionada** e nenhuma alterada ou removida
- [ ] T026 Abrir `/dashboard`, `/cartoes`, `/metas`, `/pagamentos`, `/compras` e `/chat` e confirmar que nada mudou nelas

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: sem dependência. É curadoria de dados, não código — pode ser feita a qualquer momento antes da verificação
- **Phase 2 (Foundational)**: bloqueia US1. `MatrizPrioridade` não tem o que renderizar sem `montarMatriz`
- **Phase 3 (US1)**: depende de Phase 2. É o MVP
- **Phase 4 (US5)**: depende de T009 (a página precisa existir para receber a guarda). T018 e T019 não dependem de nada
- **Phase 5 (US4)**: depende de T009. T021 depende de T016
- **Phase 6**: depende de tudo que se quer entregar

### Dentro de cada fase

- **Phase 2**: T002 → T003, T004 → T005 → T006 → T007. Tudo no mesmo arquivo, tudo sequencial
- **Phase 3**: T008 → T009 abrem o caminho; T010 a T016 são incrementos sobre `MatrizPrioridade.tsx`, na ordem listada. Mesmo arquivo, sem paralelismo

### Parallel Opportunities

Praticamente nenhuma, e por um bom motivo: são três arquivos. As únicas tasks marcadas `[P]` são **T022** e **T023** — o roteiro manual e o lint tocam em coisas diferentes e podem correr juntos.

T018 (item na Sidebar) e T019 (verificar MobileNav) são independentes de todo o resto e podem ser feitas a qualquer momento, mas ficam agrupadas em US5 por coerência de história.

---

## Implementation Strategy

### MVP (parar aqui é uma opção legítima)

1. **Phase 1** — classificar as categorias
2. **Phase 2** — `src/lib/painel.ts` com as invariantes conferidas
3. **Phase 3** — a matriz na tela
4. **VALIDAR**: seções 1, 2 e 3 do quickstart
5. Nesse ponto o painel já responde "onde a gente corta?", que é o objetivo da feature

### Entrega completa

6. **Phase 4** — menu e restrição ao desktop
7. **Phase 5** — atualização ao voltar o foco
8. **Phase 6** — quickstart completo, lint, build e conferência de que nada mais mudou

### Depois (fora desta entrega)

US2 (resumo, contas a vencer, faturas, metas, análise da IA) e US3 (ritmo do mês) voltam como feature própria, com a pesquisa já pronta em [research.md](./research.md) §R1, R3, R4 e R9.

---

## Notes

- Commit por task ou por grupo lógico
- `src/lib/painel.ts` é o único arquivo que exige conferência numérica; o resto é apresentação
- A feature inteira é somente leitura: nenhum `INSERT`, `UPDATE` ou `DELETE` em nenhuma task
- Se a matriz sair com uma coluna só, revisar T001 antes de suspeitar do código
