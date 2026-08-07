# Implementation Plan: Seção Receita

**Branch**: `002-receitas-section` | **Date**: 2026-07-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-receitas-section/spec.md`

## Summary

Expor as entradas de receita — que hoje já existem no banco como transações de `valor > 0` vinculadas a `origens_receita` — em uma seção navegável dedicada (`/receitas`). A abordagem é de **reúso máximo (YAGNI)**: nenhuma nova tabela, migração ou rota de API. A página consulta a tabela `transacoes` filtrando pelo mês, lista as entradas com descrição/valor/origem/data, exibe o total, e reaproveita o `TransactionModal`/`TransactionForm` existentes (que já têm modo "receita", seleção/criação de origem e campo de data) para adicionar e editar. Excluir usa o mesmo padrão do dashboard. Consistência com o resumo do painel é automática, pois ambos leem a mesma tabela.

## Technical Context

**Language/Version**: TypeScript 5 / React 18 (Next.js 14 App Router)

**Primary Dependencies**: Next.js 14, `@supabase/supabase-js`, lucide-react, Tailwind CSS (todas já no projeto)

**Storage**: Supabase (PostgreSQL). Tabelas existentes reutilizadas: `transacoes`, `origens_receita`. Sem novas tabelas.

**Testing**: Sem framework de testes automatizados no repositório; verificação manual via `quickstart.md` (rodando `npm run dev`).

**Target Platform**: Web app responsivo (desktop + mobile), autenticado por login único compartilhado.

**Project Type**: Web app single-project (Next.js App Router em `src/app`).

**Performance Goals**: Interação instantânea percebida; lista de um mês (dezenas de registros). Atualização de lista/total sem reload após CRUD.

**Constraints**: Reusar componentes e padrões existentes; não introduzir dependências novas; manter o mesmo seletor de mês e o tema (claro/escuro) do restante do app.

**Scale/Scope**: Uso familiar (poucos usuários). Uma nova rota, um item de navegação (desktop + mobile), reúso de 2 componentes.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

O arquivo `.specify/memory/constitution.md` está no estado de template (sem princípios ratificados), portanto não há gates formais a aplicar. Aplicam-se as diretrizes globais do projeto:

- **YAGNI / simplicidade (regra global do usuário)**: ✅ PASS — o plano reaproveita dados e componentes existentes; não cria tabela, API nem abstração especulativa.
- **Consistência de dados entre telas (FR-012)**: ✅ PASS — a fonte de verdade única (`transacoes`) garante que receita na seção e no resumo do painel batem.

Nenhuma violação a justificar.

## Project Structure

### Documentation (this feature)

```text
specs/002-receitas-section/
├── plan.md              # Este arquivo
├── research.md          # Decisões técnicas (Phase 0)
├── data-model.md        # Entidades reutilizadas (Phase 1)
├── quickstart.md        # Roteiro de verificação manual (Phase 1)
├── contracts/
│   └── data-access.md   # Contrato de acesso a dados (queries Supabase)
└── checklists/
    └── requirements.md  # Checklist de qualidade da spec (já existente)
```

### Source Code (repository root)

```text
src/
├── app/
│   └── receitas/
│       └── page.tsx                 # NOVA — página da Seção Receita
├── components/
│   ├── Layout/
│   │   ├── Sidebar.tsx              # EDIT — adicionar item "Receitas"
│   │   └── MobileNav.tsx            # EDIT — adicionar item "Receitas"
│   ├── Receitas/
│   │   └── ReceitaList.tsx          # NOVA (opcional) — lista + linha "Sem origem"
│   └── TransactionForm/
│       ├── TransactionModal.tsx     # REUSO (possível EDIT p/ tipo inicial)
│       └── TransactionForm.tsx      # REUSO (possível EDIT p/ prop tipoInicial)
└── lib/
    ├── supabase.ts                  # REUSO
    └── dateUtils.ts                 # REUSO (mesAtual, formatarMoeda, range)
```

**Structure Decision**: Single-project Next.js App Router. A feature adiciona uma rota (`src/app/receitas/page.tsx`) que espelha o padrão da `dashboard/page.tsx` (estado de `filtroMes`, carregamento via Supabase, `TransactionModal`, exclusão com `confirm`). A lista pode viver inline na page ou num componente `ReceitaList` em `src/components/Receitas/` — decisão de granularidade tomada na implementação conforme o tamanho do JSX. Os itens de navegação são adicionados aos dois componentes de nav existentes.

## Complexity Tracking

> Nenhuma violação de simplicidade. Seção não aplicável.
