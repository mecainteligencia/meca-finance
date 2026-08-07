# Implementation Plan: Personalização do Sistema (Nome e Logo)

**Branch**: `005-personalizacao` | **Date**: 2026-07-09 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/005-personalizacao/spec.md`

## Summary

Permitir customizar nome do sistema, dois nomes de exibição e um logo (imagem) exibidos na Sidebar, persistindo tudo como pares chave-valor na tabela `configuracoes` já existente. Abordagem ponytail: nenhuma tabela nova, nenhum endpoint novo, nenhuma dependência nova. Reaproveita três coisas que já existem no projeto — o padrão de leitura/escrita client-side de `configuracoes` usado por `AIConfigForm.tsx`, a função `fileParaBase64()` de `src/lib/imagem.ts` para normalizar a imagem, e o layout de abas já presente em `src/app/configuracoes/page.tsx`. PWA (manifest, favicon, ícone de instalação) fica fora de escopo por decisão de spec (FR-009) — o logo customizado só aparece dentro da UI do app.

## Technical Context

**Language/Version**: TypeScript, Next.js 14 (App Router), React (client components)

**Primary Dependencies**: `@supabase/supabase-js` (já em uso, client anon key), `lucide-react` (ícones), nenhuma dependência nova

**Storage**: Supabase Postgres, tabela `configuracoes` (chave-valor, já existe). **Correção pós-auditoria (2026-07-09)**: ao contrário do que esta seção afirmava, a tabela estava com RLS **desabilitado** e grants totais para `anon` — confirmado via query direta no Postgres durante auditoria de segurança, não por documentação. Corrigido nesta mesma sessão com `ALTER TABLE configuracoes ENABLE ROW LEVEL SECURITY` + policy `FOR ALL TO authenticated`, no mesmo padrão de `compras`/`push_subscriptions`. Ver [[rls-service-role]].

**Testing**: Projeto não tem framework de testes configurado (sem `test` em `package.json`). Verificação por uso manual da UI (`npm run dev`), seguindo o padrão já aplicado a `AIConfigForm`.

**Target Platform**: Web (PWA instalável), navegador desktop e mobile

**Project Type**: Web app single-project (Next.js App Router, sem separação frontend/backend)

**Performance Goals**: N/A — operação pontual de leitura/escrita de configuração, sem requisito de performance específico

**Constraints**: Imagem deve ser normalizada no client antes de salvar (reduzir para caber em uma célula de texto do Postgres sem exigir Supabase Storage); sem alterar manifest/favicon/ícone de PWA (FR-009)

**Scale/Scope**: Uso doméstico/familiar, poucos usuários simultâneos, sem necessidade de otimização de escala

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

O arquivo `.specify/memory/constitution.md` deste projeto ainda é o template não preenchido — não há princípios ratificados que gerem gates formais. Na ausência de constitution, esta feature aplica a diretriz padrão do usuário para todo o trabalho (modo ponytail): antes de escrever código novo, subir a escada YAGNI — isso precisa existir? A stdlib/plataforma resolve? Uma função já existente no repo resolve? Só então escrever código novo mínimo.

Aplicação concreta nesta feature:
- Upload/normalização de imagem → resolvido por função já existente (`fileParaBase64`), sem código novo de canvas/FileReader.
- Persistência → resolvida pelo padrão já existente (`configuracoes` + client anon + RLS), sem nova tabela, endpoint ou camada de auth.
- Reatividade no menu → resolvida com `useEffect` num componente que já é `'use client'`, sem Context API, sem SSR novo, sem estado global.

Nenhuma violação identificada. Nenhuma linha da tabela de Complexity Tracking é necessária.

## Project Structure

### Documentation (this feature)

```text
specs/005-personalizacao/
├── plan.md              # This file
├── research.md           # Phase 0 output
├── data-model.md         # Phase 1 output
├── quickstart.md         # Phase 1 output
└── tasks.md              # Phase 2 output (speckit-tasks, not created here)
```

### Source Code (repository root)

```text
src/
├── lib/
│   ├── config.ts                       # + interface GeneralConfig, + getGeneralConfig() (server, opcional)
│   └── imagem.ts                       # inalterado — reusar fileParaBase64() já existente
├── components/
│   ├── Gerenciar/
│   │   └── PersonalizacaoForm.tsx      # NOVO — espelha AIConfigForm.tsx (client-side, supabase anon, upsert em configuracoes)
│   └── Layout/
│       ├── Sidebar.tsx                 # editar: nomes hardcoded (linhas ~59-62) → estado de config; logo opcional
│       └── MobileNav.tsx               # NÃO editar — sem nomes hardcoded, confirmado por grep
└── app/
    └── configuracoes/
        └── page.tsx                    # + aba "Personalização" na lista `abas`
```

**Structure Decision**: Projeto único (Next.js App Router), sem novo domínio de backend. Todas as mudanças ficam dentro de `src/lib`, `src/components` e `src/app/configuracoes` já existentes — nenhum diretório novo de alto nível.

## Complexity Tracking

*Sem violações de constitution/ponytail a justificar — tabela vazia intencionalmente.*
