# Implementation Plan: Painel Dashboard (desktop) — Matriz de Prioridade

**Branch**: `006-painel-dashboard` | **Date**: 2026-07-30 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/006-painel-dashboard/spec.md`

## Summary

Uma tela nova em `/painel`, só no desktop, com **um card**: a matriz de prioridade. Uma grade de seis células cruzando `categorias.tipo_custo` (fixo/variável) com `categorias.prioridade` (essencial/importante/supérfluo), com valor, percentual e subtotais marginais sobre um denominador único — o total de gastos do mês. A coluna `prioridade` já existe no banco e hoje só aparece como etiqueta no cadastro de categorias; esta feature é a primeira que a transforma em número.

**Escopo reduzido** a pedido do usuário, para diminuir a superfície de risco: US2 (panorama do mês) e US3 (ritmo) saíram e viram feature futura. Ver [O que a redução eliminou](#o-que-a-reducao-eliminou).

Abordagem: **uma consulta, três arquivos novos, uma linha num arquivo existente**. Sem migração, sem endpoint, sem dependência, sem IA. O trabalho real está inteiro no cálculo da matriz — agregação em duas dimensões com percentuais que fecham em 100%.

## Análise de risco

Motivo do escopo reduzido, então vale explicitar o que sobra:

| Dimensão | Situação |
|---|---|
| Escrita no banco | **Nenhuma.** Só `SELECT`. Nada de `INSERT`/`UPDATE`/`DELETE` em toda a feature |
| Schema | **Intocado.** Sem migração, sem coluna, sem índice |
| Custo | **Zero.** Nenhuma chamada de IA, nenhum endpoint novo |
| Alcance de uma falha | **Contido em `/painel`.** Se a página quebrar, as outras abas não são afetadas — não compartilham nenhum arquivo alterado |
| Arquivos existentes tocados | **Um**, `Sidebar.tsx`, com um item novo num array (autorizado pelo usuário) |
| Dados | `categorias.prioridade` já existe e tem default no banco — nenhuma categoria fica sem classificação |

**O único risco real não é de código, é de dados**: se as categorias nunca foram revisadas em Configurações, a maioria estará no default `importante`, e a matriz vai aparecer com uma coluna cheia e as outras vazias. Não é bug — é o retrato fiel do cadastro. Resolve-se classificando as categorias na tela de Configurações, sem tocar em código.

## Technical Context

**Language/Version**: TypeScript 5, React 18

**Primary Dependencies**: Next.js 14.2.5 (App Router), Tailwind CSS 3.4, `@supabase/supabase-js` 2.44, `lucide-react`. **Nenhuma dependência nova.**

**Storage**: Supabase/PostgreSQL existente. Somente leitura — nenhuma migração.

**Testing**: o projeto não tem test runner configurado. Verificação por roteiro manual em [quickstart.md](./quickstart.md), no mesmo padrão das features 001–005.

**Target Platform**: navegador desktop, largura ≥ breakpoint `lg` do Tailwind (1024px).

**Project Type**: aplicação web Next.js App Router, página cliente (`'use client'`).

**Performance Goals**: dados na tela em até 3s (SC-007). Uma consulta; agregação sobre ~65 transações/mês em memória.

**Constraints**: somente leitura (FR-029); acesso indisponível no mobile (FR-024, FR-025); nenhum arquivo existente alterado além do item de menu.

**Scale/Scope**: 2 usuários, 1 tela nova, 1 card.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

`.specify/memory/constitution.md` está com o **template não preenchido** — todos os princípios seguem como `[PRINCIPLE_N_NAME]`. Não há gates definidos, portanto **nenhum gate a violar**.

Avaliação contra as regras de fato do projeto (`CLAUDE.md` do usuário e padrões das features 001–005):

| Regra de fato | Situação |
|---|---|
| YAGNI antes de escrever código | **Passa com folga.** O escopo reduzido cortou 5 cards, 4 consultas e 4 componentes do plano anterior |
| Preferir o recurso nativo da plataforma | **Passa.** Restrição a desktop por breakpoint CSS, sem detecção de user-agent; atualização por `visibilitychange` nativo |
| Não alterar telas existentes sem necessidade | **Passa.** Um item novo num array da `Sidebar`, autorizado explicitamente |
| Rotas de servidor usam service role | **Não se aplica.** A feature não tem rota de servidor |
| Não duplicar o que já existe | **Passa.** Ver R12 revisto — sobra `isPagamentoFatura`, de três linhas |

**Re-avaliação pós-Fase 1**: sem mudança. Complexity Tracking fica vazio.

## Project Structure

### Documentation (this feature)

```text
specs/006-painel-dashboard/
├── spec.md              # Feature specification
├── plan.md              # This file
├── research.md          # Phase 0 output — decisões técnicas
├── data-model.md        # Phase 1 output — modelos derivados e consultas
├── quickstart.md        # Phase 1 output — roteiro de verificação
├── checklists/
│   └── requirements.md  # Spec quality checklist
└── tasks.md             # Phase 2 output (speckit-tasks — NÃO criado aqui)
```

Sem `contracts/`: a feature não cria nem altera endpoint algum.

### Source Code (repository root)

```text
src/
├── app/
│   └── painel/
│       └── page.tsx                    # NOVO — página, guarda desktop, consulta, foco
├── components/
│   └── Painel/
│       └── MatrizPrioridade.tsx        # NOVO — a grade + subtotais + não classificado
├── lib/
│   └── painel.ts                       # NOVO — cálculo puro + tipos derivados
└── components/Layout/
    └── Sidebar.tsx                     # ALTERADO — uma linha no array `links`
```

Três arquivos novos, um alterado. Nada mais.

**Structure Decision**: `src/lib/painel.ts` concentra o cálculo, sem React e sem Supabase — é o único ponto que precisa de conferência numérica e o mais fácil de verificar à mão. `MatrizPrioridade.tsx` só desenha o que recebe pronto. A página faz a consulta e liga os dois.

## Fases de implementação

### Fase A — Cálculo puro (`src/lib/painel.ts`)

Funções sem React e sem Supabase, recebendo as transações já carregadas:

- `percentuaisMaiorResto(valores, total)` — arredonda para inteiro garantindo soma 100 (R5).
- `montarMatriz(transacoes)` — filtra despesas, exclui pagamento de fatura, agrega nas seis células, calcula subtotais a partir dos valores e devolve `MatrizPrioridade`.
- `isPagamentoFatura(t)` — cópia de três linhas, ver R12.

Exporta também os tipos `CelulaMatriz` e `MatrizPrioridade`.

Ponto de atenção: a grade tem sempre seis células, inclusive as de valor zero, para que o layout não mude de forma entre meses.

### Fase B — Página e matriz (US1, P1)

Rota `/painel` com guarda de desktop por CSS (R7), a consulta do mês, e o card `MatrizPrioridade`: grade, subtotais marginais, destaque proporcional ao peso, total da coluna supérfluo em evidência, linha de não classificado quando houver, e estado vazio quando o mês não tem gastos.

**Destaque por clique** (FR-012a a FR-012c): um `useState` com a célula selecionada — `'fixo:superfluo'` ou `null`. Clicar alterna; a célula selecionada fica em opacidade cheia e as outras cinco caem para ~40%. Subtotais e total geral não atenuam. Células com valor zero renderizam como `<div>` inerte; as demais como `<button>` com `aria-pressed`, o que dá teclado e leitor de tela de graça. A seleção é presa à coordenada da célula, não aos dados, então sobrevive à atualização por foco. Fora o estado, é tudo CSS.

### Fase C — Menu e foco (US4, US5)

Item novo no array `links` da `Sidebar` — que já nasce restrito ao desktop, porque o componente inteiro é `hidden lg:flex`. Nada é adicionado à `MobileNav`, o que cumpre FR-024 sem trabalho. Mais o listener de `visibilitychange` recarregando sem levantar `loading` (FR-027, FR-028).

## O que a redução eliminou

Registro do que saiu com US2 e US3, e por quê cada corte reduz risco:

| Ponto sensível do plano anterior | Vinha de | Situação |
|---|---|---|
| Duplicar a agregação de `fetchResumo`, com risco de divergir do dashboard sem erro visível | `SummaryCards` | **Eliminado.** A matriz não usa nada disso |
| Duas datas de competência na mesma tela (`data_transacao` no ritmo × `data_fatura` no resto) | card de ritmo | **Eliminado.** Só `data_fatura`, igual ao resto do app |
| Disparar chamada paga de IA a cada retorno de foco | `MonthlyInsight` | **Eliminado.** Nenhuma IA na feature |
| Barra `PaymentAlerts` comendo altura e estourando o 1080p | grid de 8 cards | **Eliminado.** Um card só |
| `BudgetProgress` visualmente pesado demais para o painel | metas estouradas | **Eliminado.** Card fora do escopo |
| Estado vazio de componentes que fazem `return null` | `MonthlyInsight` | **Eliminado.** Só a matriz, com estado vazio próprio |

De 5 consultas para 1, de 6 arquivos novos para 3.

## Adiado

### A5. US2 e US3 como feature futura

O levantamento já está feito e permanece na spec: quais componentes dão para reaproveitar, quais não dão e por quê (research R1), o desenho do card de ritmo (R3, R4), o layout do grid (R9). Quando essa feature voltar, começa da pesquisa pronta.

Os itens **A2** (barra de alertas ocupando altura) e **A3** (variante compacta do `BudgetProgress`) deixam de existir nesta entrega e voltam a valer junto com US2.

O item **A1** (item de menu) foi **destravado** pelo usuário e entrou no escopo.

## Riscos e mitigações

| Risco | Mitigação |
|---|---|
| Percentuais somando 99% ou 101% | Maior resto por conjunto; invariantes de `data-model.md` conferidas no quickstart |
| Categorias mal classificadas deixarem a matriz com uma coluna só | Não é bug, é o cadastro. Conferir prioridades em Configurações antes de julgar o resultado — está no pré-requisito do quickstart |
| Mês sem gastos gerar divisão por zero | Estado vazio explícito antes de qualquer cálculo de percentual (FR-012) |
| Valor muito alto quebrar a grade | Célula com largura fixa e número tabular |

## Complexity Tracking

> Preenchido apenas se o Constitution Check tiver violações a justificar.

Sem violações. Com o escopo reduzido, a duplicação que justificava entrada aqui no plano anterior encolheu para uma função de três linhas (R12), abaixo do limiar que valeria alterar um arquivo compartilhado.

## Notas de execução

- **Agent context**: a instalação do Spec Kit neste repo não inclui `.specify/scripts/bash/update-agent-context.sh`. O passo foi ignorado por ausência do script, não por decisão.
- **Ajuste na spec durante o planejamento**: SC-003 exigia que os percentuais das linhas e colunas somassem exatamente 100%, o que colide com FR-011 quando há gastos sem categoria — eles entram no denominador mas em nenhuma célula. O critério foi precisado para incluir a linha de não classificado no conjunto que fecha em 100%. Ver R5.
