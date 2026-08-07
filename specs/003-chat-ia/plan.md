# Implementation Plan: Aba de Chat com IA (Assistente Financeiro)

**Branch**: `003-chat-ia` | **Date**: 2026-07-04 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-chat-ia/spec.md`

## Summary

Adicionar uma aba "Chat" onde o usuário conversa em linguagem natural com o assistente para: (1) cadastrar transações por texto, (2) enviar comprovantes por imagem, (3) importar extratos em lote, e (4) fazer perguntas sobre as finanças. Cada ação de escrita gera um **cartão de proposta** que exige confirmação explícita (botão + texto livre) antes de gravar.

**Abordagem técnica**: reutilizar ao máximo a infraestrutura já existente. O app já tem uma camada de IA compatível com OpenAI (`getAIConfig`/`buildAIHeaders`, OpenRouter/Google AI), rotas `/api/chat` (perguntas), `/api/read-image` (imagem→transação estruturada), `/api/detect-duplicates` (dedup fuzzy) e um parser/dedup determinístico de importação em `csvImport.ts` (`hash_importacao` = `fingerprint#ordinal`). A feature entrega essencialmente: uma **nova página `/chat` + componentes de UI**, um **orquestrador de intenção** (`/api/assistant`) que decide entre responder pergunta ou montar uma proposta de transação a partir de texto, e um helper client-side de **inserção/dedup** que reaproveita o caminho de gravação do `TransactionForm` e o hash do `csvImport`. Extratos em lote a partir de imagem/texto usam uma rota nova `/api/parse-extrato`. Histórico do chat vive só na sessão (estado React, sem persistência).

## Technical Context

**Language/Version**: TypeScript 5, React 18, Next.js 14.2.5 (App Router)

**Primary Dependencies**: `@supabase/supabase-js` (Postgres + RLS), camada de IA própria via `fetch` a endpoint OpenAI-compatible (`src/lib/config.ts`), `lucide-react`, `date-fns`, `papaparse` (já usado no importador). Sem novas dependências.

**Storage**: Supabase/Postgres, tabela `transacoes` existente (destino das gravações). Histórico de chat **não** é persistido (FR-019) — apenas estado em memória na sessão.

**Testing**: repositório não possui framework de testes configurado. Validação por `quickstart.md` (roteiro manual) + `npm run lint`/`tsc`. Não introduzir framework de teste nesta feature (YAGNI).

**Target Platform**: Web (Next.js/PWA), responsivo desktop + mobile.

**Project Type**: Web app single-project (Next.js App Router) — sem separação frontend/backend; rotas de API vivem em `src/app/api/*`.

**Performance Goals**: sem meta numérica de latência (FR-020); UI mantém indicador de "processando" e permanece responsiva.

**Constraints**: reutilizar `getAIConfig`/`buildAIHeaders` e `requireAuth`; rotas server-side que gravam devem respeitar RLS/service role; interação em pt-BR; toda escrita exige confirmação explícita.

**Scale/Scope**: app de finanças de uma única família (login único); baixo volume; escopo do MVP = 4 user stories do spec (cadastro por texto P1, imagem P2, extrato em lote P2, consultas P3).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

O arquivo `.specify/memory/constitution.md` está com o template padrão **não preenchido** (sem princípios ratificados). Não há gates formais a violar. Aplica-se, no lugar, a diretriz global do usuário (escada YAGNI / ponytail): preferir stdlib e recursos nativos, reutilizar o que existe, uma linha antes de cinquenta.

**Avaliação**:
- ✅ Sem novas dependências.
- ✅ Reutiliza rotas de IA, inserção de transação e dedup já existentes; não cria modelo financeiro paralelo.
- ✅ Sem nova tabela/persistência (histórico só na sessão).
- ✅ Uma rota de orquestração nova + uma rota de extrato nova, ambas justificadas na estrutura.

**Gate: PASS** (nenhuma violação; complexidade mínima).

## Project Structure

### Documentation (this feature)

```text
specs/003-chat-ia/
├── plan.md              # Este arquivo
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/           # Phase 1
│   ├── assistant.md
│   └── parse-extrato.md
└── tasks.md             # Phase 2 (/speckit-tasks — não criado aqui)
```

### Source Code (repository root)

```text
src/
├── app/
│   ├── chat/
│   │   └── page.tsx                   # NOVO — página da aba Chat
│   └── api/
│       ├── assistant/route.ts         # NOVO — orquestrador (intenção: pergunta | proposta de transação por texto)
│       ├── parse-extrato/route.ts     # NOVO — extração de múltiplos lançamentos (imagem/texto) → array
│       ├── chat/route.ts              # EXISTENTE — Q&A (reutilizado pelo orquestrador)
│       ├── read-image/route.ts        # EXISTENTE — imagem → 1 transação (reutilizado)
│       └── detect-duplicates/route.ts # EXISTENTE — dedup fuzzy (reutilizado no lote)
├── components/
│   ├── Chat/                          # NOVO
│   │   ├── ChatView.tsx               # container: lista de mensagens + input + anexos
│   │   ├── MessageBubble.tsx          # balão usuário/assistente
│   │   ├── PropostaTransacaoCard.tsx  # cartão de proposta unitária (Confirmar/Cancelar/editar)
│   │   ├── PropostaLoteCard.tsx       # cartão de resumo de importação (n itens, remover item)
│   │   └── ChatComposer.tsx           # campo de texto + botão anexar imagem/arquivo
│   └── Layout/
│       ├── Sidebar.tsx                # EDIT — adicionar link "Chat"
│       └── MobileNav.tsx              # EDIT — adicionar link "Chat"
├── lib/
│   ├── chatActions.ts                 # NOVO — inserirTransacao(), inserirLote() (reusa hash de csvImport)
│   ├── csvImport.ts                   # EXISTENTE — buildRegistros/hash (reutilizado no lote)
│   └── config.ts                      # EXISTENTE — getAIConfig/buildAIHeaders (reutilizado)
└── types/
    └── index.ts                       # EDIT — tipos de Mensagem/Proposta do chat
```

**Structure Decision**: single-project Next.js App Router (padrão do repo). A UI nova fica em `src/app/chat` + `src/components/Chat`; a lógica de escrita/dedup em `src/lib/chatActions.ts` reaproveitando `csvImport.ts` e o caminho de insert do `TransactionForm`. Duas rotas de API novas (orquestrador e extrato), o resto é reuso.

## Complexity Tracking

> Sem violações de constituição. Nenhuma justificativa de complexidade necessária.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| — | — | — |
