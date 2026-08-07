# Quickstart / Validação Manual: Aba de Chat com IA

Sem framework de teste no repo — validação por roteiro manual + `npm run lint` e checagem de tipos (`npx tsc --noEmit`).

## Pré-requisitos

- IA configurada (env `AI_API_KEY`/`AI_BASE_URL`/`AI_MODEL` ou Configurações → IA). O modelo precisa suportar **visão** para US2/US3 por imagem.
- Logado no app; existir ao menos 1 membro, categorias e métodos cadastrados.
- `npm run dev` rodando.

## Roteiro por User Story

### US1 — Cadastrar transação por texto (P1)

1. Abrir a aba **Chat** (novo item na Sidebar/MobileNav).
2. Digitar: `gastei 45 no mercado hoje`.
3. **Esperado**: cartão de proposta (despesa, R$ 45,00, data de hoje, categoria compatível). Como faltam método/membro, o assistente pergunta esses campos (FR-003a) e o botão Confirmar fica desabilitado até preencher.
4. Escolher método e membro nos chips do cartão → **Confirmar**.
5. **Esperado**: mensagem de sucesso; abrir Dashboard/Despesas do mês → a transação aparece com os valores certos (FR-005).
6. Repetir digitando `recebi 3200 de salário dia 5` → proposta de **receita** pedindo **origem**; confirmar; conferir em Receitas.
7. Ajuste: enviar `gastei 50 na farmácia`, depois `na verdade foram 54` → o cartão atualiza para 54 sem duplicar (FR-006). Enviar `cancela` → nada é salvo (US1 cenário 5).
8. Faltando valor: `paguei o mercado` → assistente pergunta o valor, não inventa (FR-007).

### US2 — Comprovante por imagem (P2)

1. No Chat, anexar foto de um comprovante legível.
2. **Esperado**: indicador de "processando"; depois cartão com valor/descrição/data extraídos (via `/api/read-image`). Confirmar → grava.
3. Anexar imagem ilegível → assistente informa que não conseguiu extrair e pede novo envio/digitação (FR-016).

### US3 — Extrato em lote (P2)

1. No Chat, anexar imagem/print (ou colar texto) de um extrato com vários lançamentos.
2. **Esperado**: cartão-resumo com lista de lançamentos, **quantidade** e **total** (FR-009).
3. Remover um item do lote (FR-011) → total/quantidade recalculam.
4. Confirmar → assistente informa quantos importados e quantos ignorados por já existirem (FR-010).
5. Reenviar o **mesmo** extrato → **todos** identificados como duplicados, nada recriado (SC-004, idempotência do `hash_importacao`).

### US4 — Perguntas (P3)

1. `quanto gastei esse mês?` → total de despesas do mês, coerente com o Dashboard (FR-012, SC-005).
2. `qual foi minha maior despesa?` → valor e referência corretos.
3. Perguntar sobre um mês sem dados → assistente informa ausência, não inventa (FR-013).
4. Pergunta ambígua de período → resposta deixa claro o período considerado (FR-014).

## Checagens transversais

- **Confirmação obrigatória**: nenhuma gravação ocorre sem clicar Confirmar ou digitar confirmação (FR-004, SC-006).
- **Responsividade**: durante o processamento a UI mostra "digitando/processando" e não trava (FR-020); testar em viewport mobile e desktop (SC-007).
- **Sessão**: recarregar a página zera a conversa; transações confirmadas permanecem (FR-019).
- **Sem IA**: com chave ausente, o chat exibe aviso claro (503) em vez de falhar silenciosamente.
- **Escopo**: dados sempre da família logada (FR-018).

## Gate técnico

```bash
npx tsc --noEmit
npm run lint
```
