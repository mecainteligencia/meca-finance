# Implementation Plan: Aba de Controle de Compras de Supermercado

**Branch**: `004-supermercado-compras` | **Date**: 2026-07-06 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-supermercado-compras/spec.md`

## Summary

Nova aba "Compras" no app financeiro familiar: uma lista de produtos de supermercado marcáveis (marcado = precisa comprar), com o último valor pago exibido ao lado de cada produto e histórico de gastos por produto e por mês. As compras são registradas a partir do QR Code / link da NFC-e (nota fiscal eletrônica): uma rota de servidor busca a página da SEFAZ e usa a IA já configurada no app para extrair os itens e sugerir o produto correspondente da lista; o usuário confere, ajusta e confirma. Módulo isolado — não gera transações no controle financeiro geral.

## Technical Context

**Language/Version**: TypeScript, Next.js 14 (App Router), React 18

**Primary Dependencies**: `@supabase/supabase-js`, `lucide-react`, `date-fns`, `recharts` (já no projeto); IA via endpoint OpenAI-compatível configurável (`getAIConfig`/`buildAIHeaders` em `src/lib/config.ts`, atualmente Gemini)

**Storage**: Supabase (Postgres). Tabelas novas no schema `public`, seguindo a convenção do projeto (nomes em português, `uuid` PK com `extensions.uuid_generate_v4()`, RLS desabilitado como nas demais tabelas do app — login único)

**Testing**: Não há suíte de testes automatizada no projeto (apenas `next lint`). Validação manual via quickstart.

**Target Platform**: Web (PWA), desktop e mobile — navegação por `Sidebar` (desktop) e `MobileNav` (mobile)

**Project Type**: Web application (Next.js full-stack: páginas client + rotas de API server)

**Performance Goals**: App informativo, sem meta numérica de latência (alinhado ao spec). Parse de NFC-e deve exibir estado de "processando" e nunca travar a UI.

**Constraints**: A chave de IA e a busca de URL externa (SEFAZ) só podem ocorrer no servidor (rota de API com `requireAuth`), nunca no client. Reuso do padrão de `src/app/api/read-image/route.ts`.

**Scale/Scope**: Uso familiar (poucos usuários, login único). ~35 produtos iniciais, crescendo aos poucos; dezenas de compras por mês.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

O arquivo `.specify/memory/constitution.md` é o template não preenchido (sem princípios ratificados). Não há gates formais a avaliar. Adotam-se como princípios de fato os do projeto e do usuário: **YAGNI/ponytail** (mínimo que funciona, stdlib/plataforma antes de dependências) e as convenções existentes do código. Nenhuma violação identificada — a feature reusa infraestrutura existente (Supabase anon no client, rota de IA no server) sem adicionar dependências novas.

## Project Structure

### Documentation (this feature)

```text
specs/004-supermercado-compras/
├── plan.md              # Este arquivo
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/           # Phase 1
│   └── parse-nfce.md
└── tasks.md             # (/speckit-tasks — não criado aqui)
```

### Source Code (repository root)

```text
src/
├── app/
│   ├── compras/
│   │   └── page.tsx                 # Página da aba (client): lista, marcação, último valor, histórico, registrar compra
│   └── api/
│       └── compras/
│           └── parse-nfce/
│               └── route.ts         # Server: busca a NFC-e na SEFAZ + IA extrai itens e sugere produtos
├── components/
│   └── Compras/
│       ├── ListaProdutos.tsx        # Lista marcável + último valor ao lado
│       ├── HistoricoProduto.tsx     # Histórico do produto agrupado por mês
│       ├── RegistrarCompraModal.tsx # Entrada do link/QR da NFC-e e conferência dos itens
│       └── ConferenciaItens.tsx     # Tabela de itens com sugestão da IA + campo escolher/adicionar produto
├── lib/
│   └── compras.ts                   # Helpers client: CRUD produtos, salvar compra, último valor, total mensal, aprendizado de apelidos
└── types/
    └── index.ts                     # + tipos ComprasProduto, Compra, CompraItem, CompraApelido
```

Navegação: adicionar item "Compras" em `src/components/Layout/Sidebar.tsx` e `src/components/Layout/MobileNav.tsx` (ícone `ShoppingCart` do `lucide-react`).

**Structure Decision**: Web application full-stack Next.js. CRUD da lista e gravação da compra são feitos direto no client via Supabase anon (mesmo padrão de `receitas/page.tsx`), pois RLS está desabilitado. Apenas o parse da NFC-e usa rota de servidor, por exigir busca de URL externa e a chave de IA (padrão de `read-image/route.ts`). Isso mantém a superfície de API mínima (uma rota).

## Complexity Tracking

Sem violações a justificar. Decisões deliberadas de simplicidade:

| Decisão | Alternativa mais complexa rejeitada |
|---------|-------------------------------------|
| CRUD e gravação de compra direto no client (Supabase anon) | Criar rotas de API REST para cada operação — desnecessário com RLS off e igual ao restante do app |
| Uma única rota de servidor (`parse-nfce`) | Serviço/worker dedicado de scraping — exagero para uso familiar |
| Extrair itens da NFC-e com a IA já configurada | Parser HTML específico por estado da SEFAZ — frágil e mais código |
| Aprendizado de apelido por tabela simples (texto_cupom → produto) | ML/embeddings para matching — YAGNI |
