# Research: Painel Dashboard (desktop)

**Feature**: 006-painel-dashboard | **Data**: 2026-07-30

Levantamento do código existente e decisões técnicas tomadas antes do desenho. Todas as questões abertas foram resolvidas aqui — nenhuma NEEDS CLARIFICATION permanece.

---

## R1. O que dá para reaproveitar de verdade

O ponto de partida da spec era "os demais cards reaproveitam componentes existentes". Ao ler os componentes, isso se confirma em parte — e falha em dois casos. Levantamento item a item:

| Card | Componente candidato | Veredito |
|---|---|---|
| Resumo do mês | `Dashboard/SummaryCards.tsx` | **Reusar como está.** É puramente apresentacional (recebe `resumo`, `resumoAnterior`, `loading`, `compact`), sem query própria. O modo `compact` já empilha os quatro cards em coluna. |
| Análise mensal | `Dashboard/MonthlyInsight.tsx` | **Reusar como está.** Também apresentacional. Uma ressalva tratada em R6. |
| Metas estourando | `Metas/BudgetProgress.tsx` | **Reusar com lista pré-filtrada.** Recebe `categorias` + `gastos` e já ordena por percentual desc. Passando só as categorias estouradas, ele renderiza só elas. `onEditar`/`onExcluir` são opcionais — omitidos, o painel fica somente leitura (FR-029). |
| Contas a vencer | `Layout/PaymentAlerts.tsx` | **Não serve.** É uma barra fixa no topo do layout, não um card; só considera atrasado/hoje/amanhã (janela de 0–1 dia, não 7); e faz `return null` quando vazio, o que viola FR-021. |
| Faturas em aberto | `Cartoes/CardsOverview.tsx` | **Não serve.** Renderiza dois cards grandes + lista mobile + tabela de 6 meses, com query própria. Trazer isso para o painel importaria muito mais tela do que o card precisa. |

**Decisão**: reusar `SummaryCards`, `MonthlyInsight` e `BudgetProgress`; escrever componentes próprios, pequenos e apresentacionais, para contas a vencer e faturas em aberto.

**Alternativas consideradas**: (a) extrair um modo "compacto" de `CardsOverview` e `PaymentAlerts` via props — rejeitado por adicionar ramificação a componentes que hoje são simples, para servir a uma única tela nova; (b) reusar `PaymentAlerts` alargando sua janela para 7 dias — rejeitado porque mudaria o comportamento da barra de alertas em todas as telas do app, um efeito colateral fora do escopo desta feature.

---

## R2. Quantas queries o painel precisa

O card de faturas em aberto **não precisa de query própria**: o painel já carrega as transações do mês com o join de `metodos_pagamento`, e o valor em aberto por cartão é um `reduce` sobre esse mesmo conjunto (transações de método `cartao_credito`, agrupadas por método). O mesmo vale para a matriz e para o total do mês.

**Decisão**: quatro consultas em paralelo no carregamento do painel.

1. Transações do mês corrente por `data_fatura`, com join de `categorias` e `metodos_pagamento` — alimenta matriz, resumo, faturas em aberto e gastos por categoria das metas.
2. Transações do mês anterior por `data_fatura` — alimenta o comparativo "vs mês anterior" que o `SummaryCards` já exibe.
3. Categorias — para as metas e para o rótulo das categorias dentro de cada célula da matriz.
4. `contas_agendadas` + `pagamentos_mensais` do mês — para o card de contas a vencer.

Mais a consulta do card de ritmo, tratada em R4.

**Rationale**: a página `/dashboard` já faz exatamente as duas primeiras (`fetchResumo` para o mês atual e o anterior). Repetir esse formato mantém os números batendo entre as telas, que é o SC-004.

---

## R3. Data de competência: qual coluna usa qual

O app tem duas datas por transação: `data_transacao` (quando a compra aconteceu) e `data_fatura` (a que mês ela pesa). Todas as telas atuais usam `data_fatura` para delimitar o mês — inclusive `fetchResumo` no dashboard e a `AnnualTable`.

**Decisão**: matriz, resumo, faturas em aberto e metas usam **`data_fatura`**, igual ao resto do app. O card de ritmo usa **`data_transacao`**, e diz isso no seu próprio rótulo.

**Rationale**: `calcularDataFatura` joga toda compra de cartão para o dia 1 do mês da fatura. Se o card de ritmo cortasse por `data_fatura`, todo o gasto de cartão do mês apareceria como "já gasto" no dia 1, e a curva de ritmo seria uma linha reta desde o começo do mês — inútil justamente para o casal, que concentra os gastos em Nubank e C6. `data_transacao` mede quando o dinheiro foi comprometido de fato, que é a pergunta do card ("estamos gastando rápido demais este mês?").

**Consequência aceita**: o acumulado do card de ritmo não fecha com o total da matriz. São perguntas diferentes — competência vs. comportamento. Mitigação: o card de ritmo rotula explicitamente que conta por data da compra, para que a diferença seja lida como intencional e não como bug.

**Alternativa considerada**: usar `data_fatura` em tudo, por consistência e simplicidade. Rejeitada porque tornaria o card de ritmo inútil no caso de uso real, e um card inútil é pior que um card com duas linhas de rótulo.

---

## R4. Cálculo do ritmo do mês

**Decisão**: duas somas sobre `transacoes` com `valor < 0`, excluindo pagamento de fatura:

- **Atual**: `data_transacao` entre o dia 1 do mês corrente e hoje.
- **Base**: `data_transacao` entre o dia 1 do mês anterior e o dia `min(hoje, último dia do mês anterior)`.

O clamp resolve o edge case do dia 31 comparado a um mês de 30 dias (US3 cenário 3) — a mesma técnica que `notifications.ts` já usa para `dia_vencimento`.

Variação = `(atual − base) / base`. Quando `base` é zero, não há variação a exibir: mostra o acumulado e informa a ausência de base (FR-020), sem divisão por zero.

**Rationale**: uma consulta a mais, cobrindo os dois períodos de uma vez (`data_transacao >= dia 1 do mês anterior`), e a separação feita em memória.

---

## R5. Percentuais que fecham em 100%

Arredondar seis valores para inteiro quase nunca soma 100 — 62,5% e 37,5% viram 63 e 38.

**Decisão**: método do maior resto (*largest remainder*). Calcula o percentual exato de cada fatia, arredonda todos para baixo, e distribui os pontos que faltam para 100 entre as fatias de maior parte fracionária.

Aplicado três vezes, sobre três conjuntos independentes: as células, os subtotais de linha e os subtotais de coluna. Subtotais sempre saem dos valores em reais, nunca da soma dos percentuais já arredondados (FR-005).

**Sobre gastos não classificados**: transações sem categoria entram no denominador (FR-011, SC-006), mas não cabem em nenhuma célula — não têm nem prioridade nem tipo de custo. O conjunto que fecha em 100% é, portanto, *as seis células mais a linha de não classificado*. Quando não há gasto sem categoria — o caso normal — as seis células fecham em 100% sozinhas, e linhas e colunas também. Quando há, o painel exibe a linha de não classificado com seu próprio valor e percentual logo abaixo da grade, e a diferença fica visível em vez de escondida.

**Alternativa considerada**: usar uma casa decimal em vez de inteiro, o que reduz mas não elimina o problema (99,9%). Rejeitada: mais dígitos para ler, e ainda precisaria do mesmo ajuste.

---

## R6. Estados vazios

`MonthlyInsight` faz `return null` quando não há insight nem carregamento — some da tela, o que num grid de posições fixas abre um buraco (viola FR-021).

**Decisão**: o painel envolve cada card em um contêiner próprio de altura definida. Quando um card não tem o que mostrar, o contêiner exibe o estado vazio do painel — sem alterar `MonthlyInsight`, que continua servindo `/dashboard` como está.

**Rationale**: mantém a mudança inteiramente dentro da feature nova. Alterar `MonthlyInsight` para renderizar um placeholder afetaria também o dashboard atual, onde o comportamento de sumir é o desejado.

---

## R7. Restringir ao computador

A `Sidebar` inteira já é `hidden lg:flex`, e `MobileNav` tem sua própria lista de links. Bastaria adicionar o item à `Sidebar` e não adicionar à `MobileNav` para que o acesso não existisse no celular (FR-024).

**Revisão (restrição aditiva, R12)**: o item de menu foi adiado, porque acrescentá-lo exige editar `Sidebar.tsx`. O painel é alcançado por URL. Vale notar que a metade "não aparecer no mobile" continua sendo cumprida integralmente e de graça — não adicionar nada à `MobileNav` é justamente não fazer nada. E, quando o item for adicionado à `Sidebar`, ele nascerá restrito ao desktop sem trabalho extra, pela classe que o componente já tem.

Para o acesso direto por URL (FR-025), **decisão**: dois blocos irmãos na página, `hidden lg:block` para o painel e `lg:hidden` para a mensagem. Puro CSS, no mesmo breakpoint `lg` que o app já usa para decidir entre menu lateral e menu inferior.

**Rationale**: sem detecção de user-agent, sem estado, sem `useEffect` medindo largura — e portanto sem descompasso entre servidor e cliente na hidratação, e sem piscar layout errado antes do JS carregar.

**Alternativa considerada**: redirecionar o celular para `/dashboard`. Rejeitada: um redirecionamento silencioso confunde quem clicou num link salvo; a mensagem explica o que houve.

---

## R8. Atualizar ao voltar o foco

**Decisão**: um listener de `visibilitychange` que refaz o carregamento quando o documento volta a ficar visível, sem levantar o estado de `loading` — os valores anteriores permanecem na tela até os novos chegarem (FR-027, FR-028).

**Rationale**: é o mínimo que resolve. As alternativas custam mais e entregam o mesmo para uma aba que fica aberta o dia todo: *polling* por intervalo gasta requisição com a aba em segundo plano, e Realtime do Supabase exigiria assinatura por tabela e tratamento de reconexão para um app de dois usuários.

---

## R9. Layout sem rolagem em 1080p

`AppLayout` já entrega uma área de conteúdo com altura fixa e rolagem própria (`h-screen` + `overflow-y-auto` no `main`).

**Decisão**: grid de 12 colunas com altura das linhas definida em relação à altura disponível, cada card com `overflow-hidden` e rolagem interna nos que têm lista de tamanho variável (contas a vencer, metas estouradas, faturas). A matriz ocupa a maior área (FR-023).

**Rationale**: rolagem interna por card é o que mantém a promessa de "sem rolagem na página" (FR-022) mesmo quando uma lista cresce, sem precisar truncar dados nem paginar. Em telas menores que 1080p a página rola normalmente — comportamento aceito na spec.

---

## R10. Sem novos dados, sem novos endpoints

**Decisão**: nenhuma migração, nenhuma tabela, nenhuma coluna, nenhuma rota de API. A feature é somente leitura sobre `transacoes`, `categorias`, `metodos_pagamento`, `contas_agendadas` e `pagamentos_mensais`, consultadas do cliente com o mesmo cliente Supabase autenticado que as demais telas usam.

Não há `contracts/` neste plano porque não há contrato novo a definir — mesma situação da feature 005. As consultas usadas estão documentadas em `data-model.md`.

**Nota sobre RLS**: o painel roda no cliente com a sessão do usuário e o `supabase` anônimo, exatamente como `/dashboard`, `/metas` e `/cartoes`. A regra de usar `supabaseAdmin` (service role) vale para rotas de servidor, e esta feature não tem nenhuma.

---

## R11. Análise mensal sem custo ao abrir

A página `/dashboard` lê o cache em `configuracoes` (chave `analise_mensal_AAAA_MM`) e, se não houver, **chama a IA** para gerar.

**Decisão**: o painel apenas lê o cache. Se não houver análise gerada para o mês, o card mostra estado vazio dizendo que a análise ainda não foi gerada.

**Rationale**: FR-017. Um painel que fica aberto e recarrega ao ganhar foco não pode disparar chamada paga de IA a cada retorno. A geração continua acontecendo em `/dashboard`, que é onde o usuário decide entrar.

---

## R12. Restrição aditiva: nenhum arquivo existente é alterado

Definição do usuário, posterior ao primeiro desenho: a aba nova é um acréscimo, e nada do código que já alimenta as outras abas pode ser tocado. O que dependesse de alteração fica para depois.

**Decisão**: a feature só cria arquivos. Reavaliando o plano original item a item:

| Item do plano original | Situação sob a restrição |
|---|---|
| Tipos derivados em `src/types/index.ts` | **Realocado.** Passam a viver em `src/lib/painel.ts` |
| Helpers de `dashboard/page.tsx` | **Duplicados.** São privados do arquivo; reusá-los exigiria exportá-los de lá |
| Guarda de desktop, matriz, foco | **Inalterado.** Sempre foram arquivos novos |
| Item de menu na `Sidebar` | **Destravado pelo usuário.** Entrou no escopo — uma linha no array `links` |

### Revisão após a redução de escopo

Com US2 e US3 fora, o custo desta restrição praticamente desapareceu.

A duplicação preocupante era a da **agregação de `fetchResumo`** — saldo, fixos, variáveis e faturas — que alimentava o `SummaryCards`. Duas cópias dessa regra divergiriam com o tempo sem erro nenhum, quebrando SC-004 em silêncio. Com o card de resumo fora do escopo, **essa cópia deixa de existir**.

O que sobra é `isPagamentoFatura`: três linhas comparando a descrição com um texto fixo. `mesAnterior` e a agregação não são mais necessários; o recorte do mês é uma expressão de data direta na consulta.

**Conclusão**: a duplicação restante está abaixo do limiar que justificaria alterar um arquivo compartilhado. O item A4 do plano anterior fica sem objeto — não há mais o que extrair que valha a pena.

**Alternativa considerada**: tratar "aditivo" como "não muda comportamento existente" em vez de "não toca em arquivo existente". Ficou irrelevante depois que o usuário liberou a `Sidebar` e o escopo encolheu — não sobrou nenhum caso em que a distinção mudasse a decisão.
