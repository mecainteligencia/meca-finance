# Feature Specification: Aba de Controle de Compras de Supermercado

**Feature Branch**: `004-supermercado-compras`

**Created**: 2026-07-06

**Status**: Draft

**Input**: User description: "Aba de controle de compras de supermercado com: lista de produtos para marcar o que comprar; histórico de valores gastos por produto e por mês, exibindo ao lado de cada produto o último valor gasto; e inserção de valores de compra a partir de cupom fiscal."

## Clarifications

### Session 2026-07-06

- Q: O que significa "marcar" um produto na lista? → A: Marcado = precisa comprar. A marcação é o próprio indicador de compra; produto desmarcado não precisa ser comprado.
- Q: A lista já deve nascer com um catálogo inicial de produtos? → A: Sim. Uma lista inicial de 35 produtos foi cadastrada na base, todos desmarcados (nenhum precisa comprar por padrão). Nomes apenas, sem ícones/emojis.
- Q: Como casar o item do cupom (nome abreviado) com o produto da lista? → A: A IA sugere o produto correspondente e o usuário confirma na conferência. Para itens não identificados, exibir um campo para escolher um produto existente ou adicionar um novo à lista; a associação é salva e reutilizada nas próximas importações (aprendizado).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Montar e usar a lista de compras (Priority: P1)

Como membro da família, quero manter uma lista de produtos de supermercado e marcar quais preciso comprar, para chegar ao mercado sabendo exatamente o que levar e não esquecer itens.

**Why this priority**: É a função de uso mais frequente e imediato da aba — organizar o que comprar. Entrega valor sozinha, mesmo sem histórico ou cupom fiscal, funcionando como uma lista de compras compartilhada da família.

**Independent Test**: Abrir a aba, adicionar produtos à lista, marcar alguns como "precisa comprar", desmarcar, remover um item da lista, e verificar que o estado da lista persiste ao recarregar e é visto por qualquer membro que abrir o app.

**Acceptance Scenarios**:

1. **Given** a aba de compras aberta, **When** o usuário adiciona um produto novo pelo nome, **Then** o produto passa a constar na lista.
2. **Given** um produto na lista, **When** o usuário o marca como "precisa comprar", **Then** ele aparece destacado na seleção de compra atual.
3. **Given** um produto marcado como "precisa comprar", **When** o usuário o desmarca, **Then** ele sai da seleção de compra atual mas permanece na lista de produtos.
4. **Given** um produto que não é mais desejado, **When** o usuário o remove da lista, **Then** ele deixa de aparecer na lista ativa e seu histórico de compras é preservado.

---

### User Story 2 - Ver o último valor gasto e o histórico por produto (Priority: P2)

Como membro da família, quero ver ao lado de cada produto o último valor pago por ele, e consultar o histórico de valores gastos por produto e por mês, para comparar preços e planejar melhor o orçamento das compras.

**Why this priority**: Transforma a lista em uma ferramenta de decisão de preço. Depende de existir histórico de compras (populado por US3 ou por lançamento manual), por isso vem após a lista básica.

**Independent Test**: Com pelo menos duas compras registradas para um mesmo produto em datas diferentes, abrir a aba e verificar que o produto exibe o último valor gasto ao lado do nome, e que é possível abrir o histórico e ver os valores anteriores agrupados por mês.

**Acceptance Scenarios**:

1. **Given** um produto com ao menos uma compra registrada, **When** o usuário visualiza a lista, **Then** o último valor pago pelo produto é exibido ao lado do nome, com a data da compra correspondente.
2. **Given** um produto com compras em meses diferentes, **When** o usuário abre o histórico do produto, **Then** os valores são apresentados agrupados por mês.
3. **Given** um produto ainda sem nenhuma compra registrada, **When** o usuário visualiza a lista, **Then** nenhum valor é exibido (indicação de "sem histórico") em vez de um valor incorreto.
4. **Given** vários produtos com compras no mesmo mês, **When** o usuário consulta o gasto do mês, **Then** o total gasto em supermercado no mês é apresentado.

---

### User Story 3 - Registrar uma compra a partir do cupom fiscal (Priority: P2)

Como membro da família, quero registrar uma compra de supermercado a partir do cupom fiscal, para que os produtos e valores entrem no histórico automaticamente, sem digitar item por item.

**Why this priority**: É o que alimenta o histórico de forma rápida e confiável. Tem a mesma prioridade do histórico porque um depende do outro para entregar valor pleno; a lista (US1) continua sendo o MVP mínimo.

**Independent Test**: Fornecer um cupom fiscal de uma compra, confirmar os itens e valores identificados, e verificar que cada produto e seu valor foram adicionados ao histórico e que o último valor gasto passou a refletir essa compra.

**Acceptance Scenarios**:

1. **Given** o QR Code / link da NFC-e de uma compra, **When** o usuário o fornece à aba, **Then** o sistema apresenta a lista de produtos e valores identificados para conferência antes de salvar.
2. **Given** os itens identificados em conferência, **When** o usuário confirma, **Then** cada produto e valor é registrado no histórico com a data da compra.
3. **Given** um produto do cupom que já existe na lista, **When** a compra é registrada, **Then** o valor é vinculado ao produto existente e atualiza seu "último valor gasto".
4. **Given** um produto do cupom que ainda não existe na lista, **When** a compra é registrada, **Then** o produto é criado e passa a constar na lista com seu histórico iniciado.

---

### Edge Cases

- O que acontece quando o cupom fiscal não pode ser lido ou está incompleto? O sistema deve permitir conferência e correção manual dos itens antes de salvar, e nunca registrar dados parciais sem confirmação.
- Como o sistema trata dois produtos com nomes muito parecidos (ex.: "Leite Integral 1L" e "Leite integral")? Deve tentar vinculá-los ao mesmo produto por correspondência de nome normalizado e permitir ao usuário confirmar ou separar.
- O que acontece se o mesmo produto aparecer mais de uma vez no mesmo cupom? As ocorrências devem ser registradas corretamente na compra.
- Como fica o "último valor gasto" quando duas compras têm a mesma data? Vale a mais recentemente registrada.
- O que acontece ao remover um produto que possui histórico? A lista deixa de exibi-lo, mas os registros de compras passadas permanecem preservados para os totais mensais.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST permitir adicionar e renomear produtos, e removê-los da lista ativa (arquivar); um produto arquivado deixa de aparecer na lista mas mantém seu histórico de compras.
- **FR-002**: O sistema MUST permitir marcar e desmarcar cada produto, onde "marcado" significa "precisa comprar"; a marcação é o indicador de compra e é exibida como caixa de seleção ao lado do nome.
- **FR-002a**: A lista MUST iniciar com um catálogo pré-cadastrado de produtos (todos desmarcados por padrão), sem ícones/emojis, apenas nomes.
- **FR-003**: O sistema MUST persistir a lista e a seleção de "para comprar" de forma compartilhada entre os membros da família (login único), refletindo alterações para quem abrir o app.
- **FR-004**: O sistema MUST exibir, ao lado de cada produto, o último valor gasto com ele e a data correspondente, ou indicar "sem histórico" quando não houver compras.
- **FR-005**: Os usuários MUST poder consultar o histórico de valores de um produto agrupado por mês, exibindo cada compra do produto no mês (data e valor) e o subtotal gasto com aquele produto no mês.
- **FR-006**: O sistema MUST apresentar o total gasto em supermercado por mês.
- **FR-007**: O sistema MUST permitir registrar uma compra a partir de um cupom fiscal, exibindo os produtos e valores identificados para conferência antes de salvar.
- **FR-008**: O sistema MUST permitir ao usuário corrigir, remover ou complementar itens identificados no cupom antes de confirmar o registro.
- **FR-009**: Ao registrar uma compra, o sistema MUST sugerir automaticamente (via IA) o produto da lista correspondente a cada item do cupom, apresentando a sugestão na tela de conferência para o usuário confirmar ou ajustar.
- **FR-009a**: Para itens que a IA não conseguir identificar, o sistema MUST oferecer um campo para o usuário escolher um produto existente da lista ou adicionar um novo produto.
- **FR-009b**: O sistema MUST salvar a associação entre o nome do item do cupom e o produto escolhido, reutilizando-a automaticamente nas importações seguintes (aprendizado incremental).
- **FR-010**: O sistema MUST registrar cada compra com sua data, de modo que o histórico por produto e por mês reflita corretamente os valores.
- **FR-011**: O sistema MUST preservar os registros de compras passadas mesmo quando o produto é removido da lista ativa, para não distorcer os totais mensais.
- **FR-012**: O sistema MUST permitir registrar/ajustar o valor de uma compra manualmente, para o caso de não haver cupom fiscal disponível.
- **FR-013**: O controle de compras de supermercado MUST ser um módulo isolado, com histórico próprio; uma compra NÃO gera automaticamente transação/despesa no controle financeiro geral do app.
- **FR-014**: O sistema MUST aceitar a entrada do cupom fiscal pela leitura do QR Code / link da NFC-e (nota fiscal eletrônica), obtendo itens e valores a partir da chave de acesso da nota.
- **FR-015**: Quando o QR Code / link da NFC-e não estiver disponível ou não puder ser lido, o sistema MUST permitir o registro manual da compra (FR-012) como alternativa.

### Key Entities *(include if feature involves data)*

- **Produto**: um item de supermercado acompanhado pela família. Atributos: nome (identificador para o usuário, único por nome normalizado), estado "precisa comprar" (marcado/desmarcado), referência às suas compras. Relaciona-se a muitos Registros de Compra.
- **Registro de Compra (item de compra)**: o valor pago por um produto em uma data específica. Atributos: produto associado, valor, data, quantidade (se disponível), origem (cupom fiscal ou manual). Pertence a uma Compra e a um Produto.
- **Compra**: um evento de compra no supermercado, agrupando vários itens. Atributos: data, origem (cupom fiscal ou manual), total. Relaciona-se a muitos Registros de Compra.
- **Associação de Nome (apelido do cupom)**: vínculo aprendido entre o texto de um item como aparece no cupom (ex.: "QJO MUSS FAT") e o Produto correspondente da lista. Usado para reconhecer automaticamente o mesmo item em importações futuras. Pertence a um Produto.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Um usuário consegue adicionar um produto e marcá-lo como "precisa comprar" em menos de 15 segundos.
- **SC-002**: Ao visualizar a lista, o último valor gasto de cada produto com histórico é exibido corretamente em 100% dos casos (nenhum produto mostra valor de outro produto).
- **SC-003**: Registrar uma compra a partir de um cupom fiscal com múltiplos itens leva menos de 2 minutos, incluindo a conferência, contra a digitação item a item.
- **SC-004**: Após registrar uma compra, o histórico por produto e o total do mês refletem os novos valores imediatamente, sem recarregar manualmente.
- **SC-005**: 90% dos itens de um cupom fiscal típico são identificados corretamente sem necessidade de correção manual.

## Assumptions

- A aba faz parte do app financeiro familiar existente, com login único compartilhado; não há perfis/permissões distintos por membro nesta feature.
- A correspondência entre itens de cupom e produtos existentes é feita por nome normalizado (ignorando maiúsculas/minúsculas e espaços extras), com confirmação do usuário quando houver dúvida.
- "Mês" refere-se ao mês-calendário da data da compra.
- A entrada do cupom depende de o usuário fornecer o QR Code / link da NFC-e; os dados são obtidos a partir da chave de acesso da nota (fonte oficial da SEFAZ), consultada pontualmente por compra.
- Quantidade/unidade dos produtos é opcional; a feature foca em valor gasto, não em controle de estoque.
- O histórico de preços é informativo (comparação de valores); não há previsão de preços nem alertas nesta versão.

## Fora de Escopo (v1)

- Coleta automática/agendada de notas no portal da SEFAZ (ex.: rodar 1x por dia): exigiria armazenar credenciais gov.br e fazer scraping de portal estadual — frágil, específico por estado e com risco de segurança. Pode ser reavaliado em versão futura.
- Lançar a compra como despesa no controle financeiro geral do app (ver FR-013 — módulo isolado nesta versão).
