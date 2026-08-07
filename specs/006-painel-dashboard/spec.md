# Feature Specification: Painel Dashboard (desktop)

**Feature Branch**: `006-painel-dashboard`

**Created**: 2026-07-30

**Status**: Draft

**Input**: User description: "Aba Dashboard (rota /painel), exclusiva para desktop, com cards de acompanhamento contínuo do mês. Card principal: matriz estilo Eisenhower cruzando prioridade da categoria (essencial/importante/supérfluo) x tipo_custo (fixo/variável), 6 células, com valor em R$ e percentual, subtotais marginais por linha e coluna, denominador único = total de gastos do mês. Demais cards reaproveitam componentes existentes: SummaryCards compacto, MonthlyInsight, contas a vencer nos próximos 7 dias, faturas de cartão em aberto, metas estourando. Card novo adicional: ritmo do mês (gasto acumulado até hoje vs mesmo dia do mês anterior). Layout em grid de 12 colunas cabendo em tela 1080p sem rolagem. Link no menu só aparece no desktop; acesso por URL direto no mobile mostra mensagem para abrir no computador. Dados atualizam ao voltar o foco na aba."

## Escopo desta entrega

Reduzido a pedido do usuário, para diminuir a superfície de risco. **Entra apenas a matriz** (US1), mais a página que a hospeda, o item de menu e a atualização ao voltar o foco.

| História | Situação |
|---|---|
| US1 — Matriz de prioridade | **Nesta entrega** |
| US2 — Panorama do mês (resumo, contas a vencer, faturas, metas, análise IA) | **Adiada** para uma feature futura |
| US3 — Ritmo do mês | **Adiada** |
| US4 — Atualizar ao voltar o foco | **Nesta entrega** (um listener, sem risco) |
| US5 — Acesso restrito ao computador | **Nesta entrega**, agora com item de menu |

O texto de US2 e US3 permanece abaixo, marcado como fora de escopo, para não perder o levantamento já feito.

**Alteração em código existente autorizada**: uma linha no menu lateral, para dar acesso ao painel. Fora isso, a feature continua estritamente aditiva.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ver onde o dinheiro do mês está, por prioridade e rigidez (Priority: P1)

Como membro do casal, quero uma matriz que cruze a prioridade de cada categoria (essencial, importante, supérfluo) com o tipo de custo (fixo, variável), para enxergar de uma vez qual parte do gasto do mês é intocável, qual é otimizável e qual dá para cortar já.

**Why this priority**: É a única informação nova da feature — hoje a prioridade das categorias existe no cadastro mas nunca vira número em lugar nenhum do app. Sozinha, essa tela já responde à pergunta "onde a gente corta?", que nenhuma outra tela responde.

**Independent Test**: Abrir o painel num mês com gastos lançados e conferir que as seis células mostram valor e percentual coerentes com as transações do mês, que os subtotais de linha e coluna batem com a soma das células, e que o total geral corresponde ao total de gastos do mês.

**Acceptance Scenarios**:

1. **Given** um mês com gastos em categorias de prioridades e tipos de custo variados, **When** o usuário abre o painel, **Then** a matriz exibe seis células (fixo/variável × essencial/importante/supérfluo), cada uma com o valor em reais e o percentual correspondente.
2. **Given** a matriz preenchida, **When** o usuário lê os subtotais, **Then** cada linha e cada coluna exibe seu próprio valor e percentual, e os percentuais das linhas somam 100%, assim como os das colunas.
3. **Given** a matriz preenchida, **When** o usuário observa qualquer célula, **Then** o percentual exibido é sempre a fatia sobre o total de gastos do mês — o mesmo denominador em todas as células e subtotais.
4. **Given** uma célula com mais de uma categoria, **When** o usuário a observa, **Then** as categorias de maior peso naquela célula são identificadas, para que ele saiba o que compõe o número.
5. **Given** células com pesos muito diferentes, **When** o usuário bate o olho na matriz, **Then** o destaque visual das células acompanha o peso do gasto, permitindo achar o maior ofensor sem ler todos os números.
6. **Given** existem gastos em categorias supérfluas, **When** o usuário olha o painel, **Then** o total da coluna supérfluo é destacado como indicador principal do card.
7. **Given** a matriz preenchida, **When** o usuário clica em uma célula com valor, **Then** ela ganha destaque visual e as demais células são atenuadas, sem que nada seja navegado, filtrado ou alterado.
8. **Given** uma célula em destaque, **When** o usuário clica nela de novo, **Then** o destaque é desfeito e todas as células voltam à aparência normal.
9. **Given** uma célula sem gasto no mês, **When** o usuário clica nela, **Then** nada acontece — ela não é interativa.

---

### User Story 2 - Reunir o panorama do mês numa tela só (Priority: P2) — FORA DESTA ENTREGA

Como membro do casal, quero uma tela única com os indicadores do mês que hoje estão espalhados em Visão Anual, Cartões, Metas e Pagamentos, para deixar aberta no computador e acompanhar sem navegar entre telas.

**Why this priority**: Consolida informação que já existe e já é confiável; entrega o valor de "painel" propriamente dito. Depende da existência da tela (US1), mas não da matriz em si.

**Independent Test**: Abrir o painel e verificar que cada card mostra os mesmos números que sua tela de origem para o mesmo período, sem exigir nenhuma navegação ou clique.

**Acceptance Scenarios**:

1. **Given** o painel aberto, **When** o usuário o observa, **Then** vê o resumo do mês (saldo, gastos fixos, gastos variáveis e faturas de cartão) sem precisar abrir outra tela.
2. **Given** existem contas com vencimento nos próximos 7 dias, **When** o usuário abre o painel, **Then** essas contas aparecem listadas com valor e data de vencimento.
3. **Given** existem faturas de cartão em aberto, **When** o usuário abre o painel, **Then** vê o valor em aberto por cartão.
4. **Given** existem categorias com orçamento definido e gasto acima do limite, **When** o usuário abre o painel, **Then** as categorias estouradas aparecem destacadas com o quanto ultrapassaram.
5. **Given** a análise mensal do mês já foi gerada, **When** o usuário abre o painel, **Then** o texto dessa análise é exibido sem exigir nova geração.
6. **Given** um card não tem nada a mostrar (nenhuma conta a vencer, nenhuma meta estourada), **When** o usuário o observa, **Then** o card comunica esse estado de forma explícita e positiva, em vez de aparecer vazio ou sumir do layout.

---

### User Story 3 - Saber se o mês está indo acima ou abaixo do ritmo (Priority: P3) — FORA DESTA ENTREGA

Como membro do casal, quero comparar quanto já gastamos até hoje com quanto tínhamos gasto no mesmo dia do mês passado, para saber se o mês corrente está fora da curva enquanto ainda dá tempo de reagir.

**Why this priority**: É a pergunta central de um painel que fica aberto ("estamos indo bem?"), mas exige um cálculo novo e só faz sentido depois que o painel existe.

**Independent Test**: Abrir o painel em um mês corrente com transações e conferir que o acumulado até a data de hoje e o acumulado do mês anterior até o mesmo dia batem com a soma manual das transações de cada período, junto com a variação percentual entre eles.

**Acceptance Scenarios**:

1. **Given** o mês corrente em andamento, **When** o usuário abre o painel, **Then** vê o gasto acumulado até hoje, o gasto do mês anterior até o mesmo dia, e a variação entre os dois.
2. **Given** o gasto acumulado está acima do mesmo ponto do mês anterior, **When** o usuário observa o card, **Then** a variação é sinalizada como alerta; quando está abaixo, é sinalizada como positiva.
3. **Given** o mês anterior tem menos dias do que o dia corrente (ex.: hoje é dia 31 e o mês anterior teve 30 dias), **When** o card é calculado, **Then** a comparação usa o último dia disponível do mês anterior, sem erro nem valor vazio.
4. **Given** o mês anterior não tem nenhuma transação registrada, **When** o usuário observa o card, **Then** o acumulado atual é exibido normalmente e a comparação informa que não há base anterior, em vez de mostrar variação inválida.

---

### User Story 4 - Painel confiável sem recarregar (Priority: P4)

Como membro do casal, quero que o painel deixado aberto o dia todo mostre dados atuais quando eu voltar para a aba, para não tomar decisão com número velho.

**Why this priority**: Sem isso o painel ainda funciona, mas contradiz seu propósito de ficar aberto. É um refinamento sobre uma tela que já entrega valor.

**Independent Test**: Deixar o painel aberto, lançar uma transação em outra aba ou dispositivo, voltar para a aba do painel e verificar que os valores refletem o lançamento sem recarregar a página manualmente.

**Acceptance Scenarios**:

1. **Given** o painel aberto e sem foco, **When** o usuário volta o foco para a aba, **Then** os dados são recarregados e os cards refletem o estado atual.
2. **Given** os dados estão sendo recarregados, **When** o usuário olha a tela, **Then** os valores anteriores continuam visíveis durante a atualização, sem a tela piscar ou esvaziar.

---

### User Story 5 - Acesso restrito ao computador (Priority: P4)

Como membro do casal, quero que o painel apareça apenas no computador, porque sua leitura depende de ver todos os cards juntos numa tela grande.

**Why this priority**: É uma restrição de escopo, não uma funcionalidade. Precisa estar correta antes de ir ao ar, mas não entrega valor sozinha.

**Independent Test**: Abrir o app no celular e confirmar que o item "Dashboard" não aparece no menu; acessar o endereço do painel diretamente pelo celular e confirmar que aparece a orientação de abrir no computador.

**Acceptance Scenarios**:

1. **Given** o app aberto no celular, **When** o usuário percorre o menu, **Then** o item de acesso ao painel não é oferecido.
2. **Given** o app aberto no celular, **When** o usuário acessa o endereço do painel diretamente, **Then** vê uma mensagem curta orientando abrir no computador, em vez de um layout quebrado ou uma tela em branco.
3. **Given** o app aberto no computador, **When** o usuário percorre o menu, **Then** o item de acesso ao painel está disponível.

---

### Edge Cases

- **Mês sem nenhum gasto**: o total do mês é zero e serviria de denominador para todos os percentuais. A matriz precisa exibir um estado vazio explícito, nunca percentuais inválidos.
- **Transações sem categoria**: entram no total do mês, então precisam aparecer como um agrupamento próprio "não classificado" — se ficarem ocultas, todos os percentuais da matriz ficam subestimados sem o usuário perceber.
- **Pagamento de fatura de cartão**: já é tratado no app como movimento interno; se entrasse na matriz, o gasto do cartão seria contado duas vezes e o total do mês ficaria inflado.
- **Arredondamento**: com percentuais inteiros, somar os percentuais das células pode divergir do percentual do subtotal, e um conjunto pode somar 99% ou 101%. Subtotais precisam sair dos valores, não da soma de percentuais arredondados, e a sobra de arredondamento precisa ser absorvida para que cada conjunto feche em 100%.
- **Categoria sem prioridade explícita**: o cadastro já aplica um padrão, então toda categoria cai em alguma célula — nenhum gasto pode ficar fora da matriz.
- **Valores muito altos**: um valor longo não pode quebrar a grade da matriz nem empurrar as células para fora da tela.
- **Tela menor que a de referência ou zoom alto**: o painel precisa continuar utilizável, mesmo que exija rolagem, sem sobreposição de cards.
- **Mês corrente vs. meses passados**: o card de ritmo compara "até hoje"; em um mês já encerrado, "hoje" não existe dentro do período.
- **Meta cadastrada com orçamento zero**: não pode ser tratada como estouro automático.

## Requirements *(mandatory)*

### Functional Requirements

#### Matriz de prioridade

- **FR-001**: O sistema MUST exibir uma matriz de seis células cruzando o tipo de custo da categoria (fixo, variável) com sua prioridade (essencial, importante, supérfluo).
- **FR-002**: Cada célula MUST exibir o valor total gasto em reais e o percentual desse valor.
- **FR-003**: O sistema MUST usar um único denominador para todos os percentuais da matriz: o total de gastos do mês exibido.
- **FR-004**: O sistema MUST exibir subtotais por linha (fixo, variável) e por coluna (essencial, importante, supérfluo), cada um com valor e percentual, além do total geral.
- **FR-005**: O sistema MUST calcular subtotais e total a partir dos valores monetários, nunca somando percentuais já arredondados.
- **FR-005a**: O sistema MUST ajustar os percentuais exibidos de cada conjunto (as seis células, os subtotais de linha e os de coluna) de modo que cada conjunto some exatamente 100%, absorvendo a diferença de arredondamento no maior resto.
- **FR-006**: Cada célula MUST identificar as categorias de maior peso que a compõem.
- **FR-007**: O sistema MUST diferenciar visualmente as células conforme o peso do gasto, de modo que a maior concentração seja localizável sem leitura dos números.
- **FR-008**: O sistema MUST destacar o total da coluna "supérfluo" como indicador principal do card.
- **FR-009**: O sistema MUST excluir do cálculo da matriz os movimentos internos de pagamento de fatura de cartão, para não contar o mesmo gasto duas vezes.
- **FR-010**: O sistema MUST incluir na matriz tanto gastos à vista quanto gastos em cartão de crédito, classificados pela categoria da transação.
- **FR-011**: O sistema MUST agrupar gastos sem categoria em um agrupamento "não classificado" visível, incluído no total do mês.
- **FR-012**: Quando o total de gastos do mês for zero, o sistema MUST exibir um estado vazio, sem percentuais inválidos.
- **FR-012a**: O sistema MUST permitir destacar uma célula por clique, atenuando as demais, e desfazer o destaque com um novo clique na mesma célula. O destaque é puramente visual: não navega, não filtra, não altera dado algum.
- **FR-012b**: Células sem gasto no mês MUST NOT ser interativas.
- **FR-012c**: Os subtotais de linha e coluna e o total geral MUST permanecer legíveis enquanto uma célula está em destaque, por serem o contexto que dá sentido ao valor destacado.

#### Cards de acompanhamento — FORA DESTA ENTREGA (FR-013 a FR-020)

- **FR-013**: O sistema MUST exibir o resumo do mês com saldo, gastos fixos, gastos variáveis e faturas de cartão.
- **FR-014**: O sistema MUST listar as contas com vencimento nos próximos 7 dias, com descrição, valor e data.
- **FR-015**: O sistema MUST exibir o valor em aberto de cada cartão de crédito.
- **FR-016**: O sistema MUST exibir as categorias cujo gasto ultrapassou o orçamento definido, indicando o quanto foi ultrapassado.
- **FR-017**: O sistema MUST exibir a análise mensal já gerada para o período, sem disparar nova geração ao abrir o painel.
- **FR-018**: O sistema MUST exibir, para o mês corrente, o gasto acumulado até a data atual, o gasto do mês anterior até o mesmo dia e a variação percentual entre eles.
- **FR-019**: O sistema MUST sinalizar a variação de ritmo como alerta quando o gasto estiver acima do mês anterior e como positiva quando estiver abaixo.
- **FR-020**: Quando não houver base de comparação no mês anterior, o sistema MUST exibir o acumulado atual e informar a ausência de base, sem variação inválida.
- **FR-021**: Cada card MUST comunicar explicitamente seu estado vazio quando não houver dados, mantendo sua posição no layout. *(Nesta entrega, aplica-se apenas à matriz.)*

#### Layout e acesso

- **FR-022**: O sistema MUST dispor os cards de modo que o painel completo seja legível sem rolagem vertical em uma tela de 1920×1080. *(Trivial com um card só; volta a ser exigente quando US2 e US3 entrarem.)*
- **FR-023**: O sistema MUST posicionar a matriz como elemento de maior área do painel.
- **FR-024**: O sistema MUST oferecer o acesso ao painel no menu apenas em telas de computador.
- **FR-025**: Ao ser acessado diretamente por um dispositivo móvel, o sistema MUST exibir uma orientação curta para abrir no computador, em vez do painel.
- **FR-026**: O painel MUST ser uma área nova do app, sem alterar o comportamento ou o endereço das telas existentes.
- **FR-027**: O sistema MUST recarregar os dados do painel quando a aba do navegador voltar a receber foco.
- **FR-028**: Durante o recarregamento, o sistema MUST manter os valores anteriores visíveis, sem esvaziar a tela.
- **FR-029**: O painel MUST ser somente leitura: nenhuma ação de criar, editar ou excluir dados é oferecida nele. O destaque de célula (FR-012a) não é exceção — é estado visual local, sem persistência e sem efeito sobre os dados.

### Key Entities

A feature não cria nem altera dados; consome apenas o que já existe:

- **Categoria**: fornece as duas dimensões da matriz — a prioridade (essencial / importante / supérfluo) e o tipo de custo (fixo / variável) — além do orçamento usado no card de metas.
- **Transação**: fornece o valor, a data de competência e o vínculo com a categoria; é a base de todos os totais do painel.
- **Método de pagamento**: distingue gastos à vista de gastos em cartão de crédito, usado no resumo e no card de faturas em aberto.
- **Análise mensal**: texto já gerado e armazenado para o período, apenas exibido pelo painel.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: O usuário identifica em menos de 10 segundos, sem ajuda, qual combinação de prioridade e tipo de custo concentra o maior gasto supérfluo do mês.
- **SC-002**: Em uma tela de 1920×1080, 100% dos cards do painel ficam legíveis sem rolagem vertical.
- **SC-003**: Os percentuais das linhas somam exatamente 100%, e o mesmo vale para os das colunas, em qualquer mês com gastos — contando a parcela de gastos não classificados, que entra no total do mês mas não pertence a nenhuma linha nem coluna. Quando não há gastos sem categoria, as seis células sozinhas somam 100%.
- **SC-004**: Os valores de cada card coincidem com os da tela de origem correspondente para o mesmo período, em 100% dos casos verificados.
- **SC-005**: Nenhum card exibe valor inválido, vazio não intencional ou área em branco em um mês sem transações.
- **SC-006**: Nenhum gasto do mês fica fora da matriz: a soma das seis células mais o agrupamento "não classificado" é igual ao total de gastos do mês.
- **SC-007**: O painel apresenta seus dados em até 3 segundos após a abertura, sem exigir nenhuma interação adicional do usuário.
- **SC-008**: O acesso ao painel não é oferecido em nenhum ponto da navegação móvel, e o acesso direto pelo celular resulta em orientação clara em 100% das tentativas.
- **SC-009**: Após voltar o foco para a aba, o painel reflete lançamentos feitos em outro lugar sem que o usuário recarregue a página.

## Assumptions

- **Período do painel**: o painel mostra sempre o mês corrente, sem seletor de mês. O propósito declarado é acompanhamento contínuo do mês em andamento, e o card de ritmo ("até hoje") só faz sentido nesse contexto. Análise de meses anteriores continua sendo feita nas telas existentes.
- **Convivência com a tela atual**: o painel é uma área nova e adicional. A tela hoje acessada pelo menu como "Visão Anual" permanece inalterada, com o mesmo endereço e comportamento.
- **Competência das transações**: o painel usa o mesmo critério de data já adotado pelas demais telas do app para definir a que mês uma transação pertence, garantindo que os números batam entre telas.
- **Definição de "meta estourada"**: categoria cujo gasto no mês ultrapassou o orçamento cadastrado. Categorias sem orçamento cadastrado (ou com orçamento zero) não entram nesse card.
- **Análise mensal**: o painel apenas exibe a análise já existente para o mês. Não dispara geração por IA ao abrir, para que abrir o painel não tenha custo nem espera.
- **Reaproveitamento**: os cards de resumo, análise mensal, contas a vencer, faturas em aberto e metas reutilizam as visões já existentes no app; a matriz e o card de ritmo são os únicos elementos visuais novos.
- **Atualização**: recarregar ao voltar o foco da aba é suficiente. Não há atualização em tempo real nem polling periódico.
- **Limite entre celular e computador**: usa o mesmo ponto de corte de largura de tela que o app já aplica para decidir entre menu lateral e menu móvel, mantendo o comportamento consistente.
- **Acesso**: qualquer usuário autenticado do app vê o painel completo — o sistema é de login único familiar, sem perfis com permissões distintas.
- **Tela de referência**: 1920×1080 é o alvo de "sem rolagem". Telas menores continuam funcionando, podendo exigir rolagem.
