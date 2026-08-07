# Quickstart: Painel Dashboard — Matriz de Prioridade

**Feature**: 006-painel-dashboard | **Data**: 2026-07-30

Roteiro de verificação manual. O projeto não tem test runner configurado, então cada critério de aceite da spec é conferido por este roteiro — mesmo padrão das features 001–005.

Escopo reduzido: só a matriz. Os passos de US2 e US3 saíram e voltam quando essas histórias entrarem.

## Preparação

```bash
npm run dev
```

Abrir `http://localhost:3000/painel` numa janela de desktop, autenticado.

> **Atenção**: nunca rodar `npm run dev` e `npm run build` ao mesmo tempo — os dois compartilham `.next` e o cache corrompe (erro `Cannot find module './948.js'`). Se acontecer: `pkill next`, `rm -rf .next`, reiniciar.

## Pré-requisito de dados

A matriz só é verificável se as categorias tiverem `prioridade` variada. Conferir em **Configurações → Categorias** que existem categorias essenciais, importantes e supérfluas, em ambos os tipos de custo.

Se todas estiverem no default `importante`, a grade aparece com uma coluna cheia e as outras vazias. **Isso está correto** — é o retrato do cadastro, não um bug. Classificar as categorias antes de julgar o resultado.

---

## Roteiro

### 1. A grade (US1)

| # | Passo | Esperado | Cobre |
|---|---|---|---|
| 1.1 | Abrir o painel num mês com gastos | Grade de 6 células, cada uma com valor em R$ e percentual | FR-001, FR-002 |
| 1.2 | Somar os valores das 6 células + linha de não classificado | Igual ao total de gastos do mês exibido | SC-006, FR-005 |
| 1.3 | Somar os percentuais das 6 células + não classificado | Exatamente 100 | FR-005a, SC-003 |
| 1.4 | Somar os percentuais dos subtotais de linha + não classificado | Exatamente 100. Idem para os de coluna | FR-004, FR-005a |
| 1.5 | Conferir um subtotal contra a soma manual dos valores da linha | Batem | FR-005 |
| 1.6 | Olhar uma célula com várias categorias | Mostra as categorias de maior peso que a compõem | FR-006 |
| 1.7 | Comparar visualmente a célula de maior valor com a de menor | Destaque proporcional ao peso; dá para achar o maior sem ler número | FR-007, SC-001 |
| 1.8 | Localizar o total da coluna supérfluo | Em evidência sobre os demais números do card | FR-008 |
| 1.9 | Cronometrar do carregamento até os dados na tela | Até 3 segundos, sem interação adicional | SC-007 |
| 1.10 | Clicar numa célula com valor | Ela ganha destaque, as outras cinco atenuam. Nada navega nem é alterado | FR-012a |
| 1.11 | Clicar na mesma célula de novo | Destaque desfeito, tudo volta ao normal | FR-012a |
| 1.12 | Com uma célula em destaque, ler os subtotais e o total | Continuam legíveis, não atenuam junto | FR-012c |
| 1.13 | Clicar numa célula de valor zero | Nada acontece; não tem cursor de clique nem foco de teclado | FR-012b |
| 1.14 | Com uma célula em destaque, deixar a aba e voltar | O destaque continua na mesma célula após a atualização | FR-012a, FR-027 |
| 1.15 | Navegar pelas células com Tab e acionar com Enter/Espaço | Funciona igual ao clique | FR-012a |

### 2. Regras de classificação (US1)

| # | Passo | Esperado | Cobre |
|---|---|---|---|
| 2.1 | Lançar uma despesa em cartão numa categoria essencial/variável | Aparece nessa célula, não fica de fora | FR-010 |
| 2.2 | Verificar um mês que tenha "Pagamento de fatura" lançado | O valor não entra na matriz nem infla o total | FR-009 |
| 2.3 | Lançar uma despesa sem categoria | Aparece na linha de não classificado e entra no total | FR-011 |
| 2.4 | Conferir que receitas do mês não aparecem em nenhuma célula | Só despesas compõem a matriz | data-model §Regras |
| 2.5 | Conferir o total de gastos do mês contra a Visão Anual | Mesmo critério de data (`data_fatura`), números coerentes | SC-004 |

### 3. Estados vazios e limites

| # | Passo | Esperado | Cobre |
|---|---|---|---|
| 3.1 | Abrir um mês futuro, sem nenhum lançamento | Estado vazio explícito; **nenhum percentual inválido, nenhum `NaN`, nenhuma divisão por zero** | FR-012, SC-005 |
| 3.2 | Voltar para um mês com gastos | A grade mantém as 6 células com a mesma forma, mesmo com células zeradas | plan §Fase A |
| 3.3 | Lançar uma despesa de valor muito alto (ex.: R$ 999.999,99) | A célula não quebra a grade nem empurra conteúdo para fora | Edge case |
| 3.4 | Alternar tema claro/escuro | Matriz legível nos dois, incluindo o destaque de peso das células | Padrão do app |

### 4. Acesso, menu e atualização (US4, US5)

| # | Passo | Esperado | Cobre |
|---|---|---|---|
| 4.1 | No desktop, percorrer o menu lateral | Item do painel disponível | US5 cenário 3 |
| 4.2 | Abrir o app numa janela estreita (< 1024px) e percorrer o menu inferior, incluindo "Mais" | O item do painel **não aparece em lugar nenhum** | FR-024, SC-008 |
| 4.3 | Acessar `/painel` direto numa janela estreita | Mensagem curta orientando abrir no computador; sem layout quebrado | FR-025, SC-008 |
| 4.4 | Deixar o painel aberto, lançar uma transação em outra aba, voltar o foco | Valores atualizam sozinhos, sem recarregar a página | FR-027, SC-009 |
| 4.5 | Observar a tela durante essa atualização | Valores anteriores permanecem; a tela não pisca nem esvazia | FR-028 |
| 4.6 | Procurar qualquer ação de criar, editar ou excluir no painel | Não existe nenhuma | FR-029 |

### 5. Nada quebrou nas outras abas

| # | Passo | Esperado | Cobre |
|---|---|---|---|
| 5.1 | Abrir `/dashboard`, `/cartoes`, `/metas`, `/pagamentos`, `/compras`, `/chat` | Tudo idêntico ao que era antes da feature | FR-026 |
| 5.2 | `git status` ao fim da implementação | Só arquivos novos, mais `Sidebar.tsx` com **um item novo** no array `links` | plan §Restrição |
| 5.3 | `git diff src/components/Layout/Sidebar.tsx` | Uma linha adicionada, nenhuma alterada ou removida | plan §Restrição |

---

## Verificação final

```bash
npm run lint
npm run build
```

> `npm run build` trava no sandbox do Bash — rodar com o sandbox desabilitado, ou direto no terminal. E nunca com o `dev` server ativo.
