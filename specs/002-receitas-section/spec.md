# Feature Specification: Seção Receita

**Feature Branch**: `002-receitas-section`

**Created**: 2026-07-03

**Status**: Draft

**Input**: User description: "Quero adicionar uma seção chamada Receita, que mostra os campos salvos relacionados a Entradas de valores no sistema. Isso deve estar vinculado com todos os outros locais que possuem algum tipo de informação ou inserção de dados sobre valores de receita. E também que essa aba tenha um local para adicionar a data que é daquela entrada."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Visualizar todas as entradas de receita em um só lugar (Priority: P1)

Como usuário do controle financeiro familiar, quero abrir uma seção "Receita" e ver, em uma lista única, todas as entradas de valores já registradas no sistema (salário, freelas, reembolsos, etc.), com seus campos salvos — descrição, valor, origem e data — para ter uma visão consolidada de tudo que entrou no orçamento.

**Why this priority**: Hoje as receitas são cadastradas (formulário, importação), mas ficam invisíveis: o painel principal só lista despesas e o resumo mostra apenas um total agregado. Sem uma lista dedicada, o usuário não consegue conferir, auditar ou revisar as entradas. Essa visão é o valor central da funcionalidade e, sozinha, já entrega um MVP utilizável.

**Independent Test**: Cadastrar algumas entradas de receita por qualquer meio existente, abrir a seção Receita e confirmar que todas aparecem com valor, origem, descrição e data corretos, filtradas pelo mês selecionado.

**Acceptance Scenarios**:

1. **Given** existem entradas de receita cadastradas no mês selecionado, **When** o usuário abre a seção Receita, **Then** todas as entradas do mês são listadas com descrição, valor, origem e data.
2. **Given** não há nenhuma entrada de receita no mês selecionado, **When** o usuário abre a seção, **Then** uma mensagem de estado vazio é exibida e o total do mês aparece como zero.
3. **Given** a seção Receita está aberta, **When** o usuário troca o mês selecionado, **Then** a lista e o total são atualizados para refletir apenas as entradas daquele mês.
4. **Given** entradas com diferentes origens, **When** o usuário visualiza a lista, **Then** a origem de cada entrada é exibida e o total agregado do mês é apresentado.

---

### User Story 2 - Adicionar uma entrada de receita com sua data (Priority: P1)

Como usuário, quero, dentro da seção Receita, registrar uma nova entrada informando descrição, valor, origem e a data em que aquela entrada ocorreu, para manter o histórico de receitas atualizado sem precisar sair da seção.

**Why this priority**: O usuário pediu explicitamente "um local para adicionar a data que é daquela entrada". Poder cadastrar a entrada — com sua data — direto na seção fecha o ciclo ver/registrar e é essencial para que a lista da User Story 1 se mantenha completa e confiável.

**Independent Test**: Na seção Receita, adicionar uma nova entrada preenchendo valor, origem e data; confirmar que ela passa a aparecer na lista, é contabilizada no total do mês correspondente à data informada e permanece após recarregar.

**Acceptance Scenarios**:

1. **Given** a seção Receita aberta, **When** o usuário informa descrição, valor, origem e data e confirma, **Then** a entrada é salva e aparece imediatamente na lista.
2. **Given** o usuário informa uma data pertencente a um mês diferente do mês atualmente exibido, **When** salva a entrada, **Then** a entrada é atribuída ao mês da data informada (e aparece ao selecionar aquele mês).
3. **Given** o usuário tenta salvar sem informar valor ou data, **When** confirma, **Then** o sistema impede o salvamento e sinaliza os campos obrigatórios faltantes.
4. **Given** a origem desejada ainda não existe, **When** o usuário registra uma nova origem durante o cadastro, **Then** ela fica disponível para essa e futuras entradas.

---

### User Story 3 - Editar ou remover uma entrada de receita (Priority: P2)

Como usuário, quero corrigir ou excluir uma entrada de receita existente diretamente na seção Receita, para manter os dados precisos quando houver erro de digitação, duplicidade ou lançamento indevido.

**Why this priority**: Complementa a gestão das entradas, mas a consolidação (P1) e o cadastro (P1) já entregam valor sem ela. Editar/remover é o próximo incremento natural de manutenção de dados.

**Independent Test**: Selecionar uma entrada existente na lista, alterar seu valor ou data e salvar; depois excluir outra entrada e confirmar que ambas as mudanças se refletem na lista e no total do mês.

**Acceptance Scenarios**:

1. **Given** uma entrada existente na lista, **When** o usuário edita um de seus campos e salva, **Then** a alteração é persistida e refletida na lista e no total.
2. **Given** uma entrada existente, **When** o usuário a exclui e confirma, **Then** ela é removida da lista e deixa de ser contabilizada no total do mês.
3. **Given** o usuário altera a data de uma entrada para outro mês, **When** salva, **Then** a entrada deixa de aparecer no mês anterior e passa a aparecer no novo mês.

---

### Edge Cases

- **Entradas vindas de outras origens de inserção**: entradas de receita cadastradas por outros fluxos do sistema (formulário de transação, importação) devem aparecer na seção Receita, e entradas criadas na seção Receita devem refletir consistentemente nos outros locais que exibem receita (resumo/saldo).
- **Entrada sem origem definida**: uma entrada de receita sem origem atribuída é exibida com o rótulo "Sem origem" acompanhado de um botão/ação que leva diretamente à atribuição da origem daquela entrada, permitindo informar de qual foi a entrada sem sair da lista.
- **Valor zero ou negativo**: uma entrada de receita deve exigir valor maior que zero; valores inválidos são bloqueados na validação.
- **Exclusão de uma origem em uso**: quando uma origem é removida em outra parte do sistema, as entradas que a referenciavam permanecem existindo e passam ao estado "Sem origem" (nenhuma entrada é apagada por consequência).
- **Mês sem entradas**: a seção mostra estado vazio claro e total zero, sem erro.
- **Data futura**: o sistema permite registrar uma entrada com data futura (ex.: recebimento previsto)? Assumido como permitido, exibido normalmente no mês correspondente.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST oferecer uma seção "Receita" navegável, acessível a partir da navegação principal do aplicativo (desktop e mobile).
- **FR-002**: O sistema MUST listar, na seção Receita, todas as entradas de valores de receita registradas, exibindo para cada uma os campos salvos: descrição, valor, origem e data da entrada.
- **FR-003**: O sistema MUST consolidar nessa lista as entradas de receita independentemente de onde foram inseridas (formulário de transação, importação ou a própria seção Receita), sem duplicá-las.
- **FR-004**: O sistema MUST filtrar as entradas exibidas pelo mês/período atualmente selecionado no aplicativo e apresentar o total de receita do período.
- **FR-005**: Usuários MUST conseguir adicionar uma nova entrada de receita a partir da seção Receita, informando ao menos valor, origem e a data da entrada, além de descrição.
- **FR-006**: O sistema MUST exigir a data da entrada no cadastro e usar essa data para atribuir a entrada ao período (mês) correspondente.
- **FR-007**: O sistema MUST validar os campos obrigatórios (valor e data) e impedir o salvamento quando faltarem, sinalizando os campos pendentes.
- **FR-008**: O sistema MUST exigir que o valor de uma entrada de receita seja maior que zero.
- **FR-009**: Usuários MUST conseguir selecionar uma origem existente ou registrar uma nova origem durante o cadastro de uma entrada.
- **FR-009a**: O sistema MUST exibir entradas sem origem com o rótulo "Sem origem" e uma ação direta (botão) na própria linha da lista que leve à atribuição de origem daquela entrada.
- **FR-009b**: O sistema MUST manter existentes as entradas cujo vínculo de origem foi removido, tratando-as como "Sem origem" em vez de excluí-las.
- **FR-010**: Usuários MUST conseguir editar os campos de uma entrada de receita existente a partir da seção, com as alterações refletidas na lista e nos totais.
- **FR-011**: Usuários MUST conseguir excluir uma entrada de receita a partir da seção, deixando de contabilizá-la nos totais.
- **FR-012**: O sistema MUST garantir que entradas criadas, editadas ou removidas na seção Receita fiquem consistentes com os demais locais que exibem informações de receita (ex.: resumo de saldo do painel), sem discrepâncias.
- **FR-013**: O sistema MUST exibir um estado vazio claro quando não houver entradas de receita no período selecionado, com total apresentado como zero.
- **FR-014**: O sistema MUST reagir à troca de período selecionado atualizando a lista e o total sem recarregar a página.

### Key Entities *(include if feature involves data)*

- **Entrada de Receita**: representa um valor que entrou no orçamento. Atributos-chave: descrição, valor (positivo), data da entrada e vínculo com uma origem. É o mesmo registro de entrada de valor já utilizado pelos demais fluxos do sistema, agora exposto e gerenciável na seção Receita.
- **Origem de Receita**: representa a procedência de uma entrada (ex.: salário, freela, reembolso). Atributos-chave: nome. Uma origem pode estar associada a várias entradas; cada entrada referencia no máximo uma origem.
- **Período (Mês)**: recorte temporal usado para filtrar e totalizar as entradas exibidas, derivado da data de cada entrada.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% das entradas de receita registradas no sistema (por qualquer meio) para o período selecionado aparecem na seção Receita.
- **SC-002**: O usuário consegue registrar uma nova entrada de receita, incluindo sua data, em menos de 30 segundos e sem sair da seção.
- **SC-003**: O total de receita exibido na seção Receita coincide exatamente com o total de receita usado no resumo do painel para o mesmo período, em 100% dos casos.
- **SC-004**: Após adicionar, editar ou excluir uma entrada, a lista e o total do período refletem a mudança imediatamente, sem recarregar a página.
- **SC-005**: Em um mês sem entradas, a seção apresenta estado vazio e total zero, sem erros, em 100% dos casos.

## Assumptions

- "Entrada de valores de receita" corresponde ao registro de valor positivo já existente no sistema, associado a uma origem de receita; a seção reaproveita esse mesmo dado em vez de criar um conceito paralelo.
- A data da entrada corresponde à data em que o valor entrou (data da transação/recebimento) e é o critério de atribuição ao mês.
- A seção Receita respeita o mesmo seletor de período (mês) já usado no restante do aplicativo, mantendo consistência de navegação.
- O login é único e compartilhado pela família; não há distinção de permissões entre usuários para esta funcionalidade.
- O escopo cobre visualização, cadastro, edição e exclusão de entradas de receita; relatórios avançados, gráficos históricos e projeções ficam fora do escopo desta versão.
- A gestão de origens (renomear/excluir a origem em si) permanece onde já existe hoje; a seção Receita apenas seleciona ou cria origens conforme necessário para uma entrada.
