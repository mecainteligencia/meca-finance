# Feature Specification: Aba de Chat com IA (Assistente Financeiro)

**Feature Branch**: `003-chat-ia`

**Created**: 2026-07-04

**Status**: Draft

**Input**: User description: "criar uma aba em formato de chat que esteja conectado com a IA para ser um local tanto para pedir dados, quanto para fazer coisas que o sistema faz, porém em formato de chat. Ler imagem, cadastrar transções, receber extratos e também responder perguntas. Use a IA para auxiliar nesse processo."

## Clarifications

### Session 2026-07-04

- Q: Como o assistente deve tratar campos não mencionados na frase (forma de pagamento, membro que pagou, parcelamento)? → A: Perguntar ativamente cada campo faltante relevante antes de apresentar a proposta.
- Q: Entrada por voz/áudio faz parte da feature? → A: Não. Entrada é por texto; o usuário pode usar o ditado nativo do teclado. Voz nativa fica fora do escopo.
- Q: Como o usuário confirma/ajusta uma proposta? → A: Híbrido — botões Confirmar/Cancelar no cartão da proposta, e ajustes também aceitos por texto livre.
- Q: Qual a meta de tempo de resposta do assistente? → A: Sem meta numérica; exibir estado de "processando" e nunca travar a interface enquanto a IA responde.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Cadastrar uma transação conversando com o assistente (Priority: P1)

Como usuário do controle financeiro familiar, quero abrir uma aba de chat e simplesmente escrever uma transação em linguagem natural (ex.: "gastei 45 reais no mercado hoje" ou "recebi 3200 de salário dia 5"), para que o assistente entenda a intenção, monte a transação com os campos corretos e a registre no sistema — sem que eu precise abrir formulários e preencher campo a campo. (A entrada é por texto; para "ditar", uso o recurso de ditado do próprio teclado.)

**Why this priority**: É o coração do pedido — transformar as ações do sistema em uma conversa. Cadastrar transações é a operação mais frequente do app; permitir fazê-la por chat, sozinha, já entrega um MVP com valor claro e imediato.

**Independent Test**: Abrir a aba de chat, digitar uma frase descrevendo um gasto ou uma entrada, confirmar a proposta do assistente e verificar que a transação aparece registrada com valor, tipo, descrição, categoria e data corretos nas telas existentes do sistema.

**Acceptance Scenarios**:

1. **Given** a aba de chat aberta, **When** o usuário escreve "gastei 45 no mercado hoje", **Then** o assistente responde com uma transação proposta (tipo despesa, valor 45, categoria compatível com mercado, data de hoje) e pede confirmação antes de salvar.
2. **Given** o assistente apresentou uma transação proposta, **When** o usuário confirma, **Then** a transação é registrada e passa a aparecer nas telas existentes (painel/receita/despesas) do mês correspondente à data.
3. **Given** o assistente apresentou uma transação proposta, **When** o usuário pede um ajuste ("na verdade foram 54 reais" ou "muda a categoria para lazer"), **Then** o assistente atualiza a proposta e pede nova confirmação, sem criar duplicidade.
4. **Given** a mensagem do usuário não contém informação suficiente (ex.: falta o valor), **When** o assistente processa, **Then** ele pergunta apenas o dado que falta em vez de inventar um valor.
5. **Given** o usuário cancela a proposta, **When** ele responde "não" ou "cancela", **Then** nada é salvo e o assistente confirma o cancelamento.

---

### User Story 2 - Enviar uma imagem (comprovante/nota) e extrair a transação (Priority: P2)

Como usuário, quero anexar no chat a foto de um comprovante, cupom fiscal ou print de pagamento, para que o assistente leia a imagem, identifique valor, estabelecimento e data e proponha a transação correspondente — evitando digitação manual.

**Why this priority**: Amplia muito a conveniência sobre a User Story 1 e cobre o cenário real de "recebi um comprovante". Depende da mesma mecânica de proposta/confirmação, por isso vem logo em seguida.

**Independent Test**: Anexar no chat a foto de um comprovante, verificar que o assistente extrai valor, estabelecimento/descrição e data, propõe a transação e, após confirmação, a registra corretamente.

**Acceptance Scenarios**:

1. **Given** a aba de chat aberta, **When** o usuário anexa uma imagem de comprovante, **Then** o assistente lê a imagem e propõe uma transação com valor, descrição e data extraídos, pedindo confirmação.
2. **Given** a imagem está ilegível ou não é um comprovante, **When** o assistente processa, **Then** ele informa que não conseguiu extrair os dados e pede que o usuário digite as informações ou reenvie uma foto melhor.
3. **Given** a imagem contém mais de um valor possível (ex.: subtotal e total), **When** o assistente processa, **Then** ele escolhe o valor total e permite ao usuário corrigir antes de confirmar.

---

### User Story 3 - Enviar um extrato e importar várias transações de uma vez (Priority: P2)

Como usuário, quero enviar no chat um extrato bancário ou de cartão (arquivo ou imagem/print) contendo vários lançamentos, para que o assistente identifique cada lançamento, mostre um resumo do que será importado e registre todos de uma vez após minha confirmação — sem lançamentos duplicados.

**Why this priority**: Estende a captura de dados de uma para muitas transações, aproveitando a mesma conversa. É de alto valor, mas mais complexo (múltiplos itens, deduplicação), por isso fica após a captura unitária.

**Independent Test**: Enviar no chat um extrato com vários lançamentos, verificar que o assistente lista os lançamentos detectados com um resumo (quantidade e total), e que, após confirmação, todos são registrados sem duplicar itens já existentes.

**Acceptance Scenarios**:

1. **Given** a aba de chat aberta, **When** o usuário envia um extrato com vários lançamentos, **Then** o assistente apresenta a lista dos lançamentos detectados com valor, descrição e data e um resumo (quantidade total e soma) antes de importar.
2. **Given** o resumo de importação foi apresentado, **When** o usuário confirma, **Then** todos os lançamentos são registrados e o assistente informa quantos foram importados.
3. **Given** o extrato contém lançamentos que já existem no sistema, **When** o assistente processa, **Then** ele identifica e não duplica os lançamentos já registrados, informando ao usuário quantos foram ignorados por já existirem.
4. **Given** o resumo de importação foi apresentado, **When** o usuário pede para excluir um lançamento específico da importação, **Then** o assistente remove aquele item do lote antes de confirmar.

---

### User Story 4 - Perguntar sobre as finanças e receber respostas (Priority: P3)

Como usuário, quero fazer perguntas em linguagem natural sobre meus dados financeiros ("quanto gastei com mercado esse mês?", "qual foi minha maior despesa?", "quanto entrou em junho?"), para obter respostas rápidas dentro do próprio chat, sem precisar navegar pelas telas e montar filtros manualmente.

**Why this priority**: Complementa as ações de escrita com consultas de leitura, tornando o chat um ponto único de interação. Entrega valor mesmo sozinha, mas é secundária frente ao cadastro, que é a dor principal.

**Independent Test**: Com dados já cadastrados, fazer perguntas sobre totais, categorias e períodos no chat e conferir que as respostas batem com os valores mostrados nas telas do sistema.

**Acceptance Scenarios**:

1. **Given** existem transações cadastradas, **When** o usuário pergunta "quanto gastei esse mês?", **Then** o assistente responde com o total de despesas do mês corrente coerente com os dados do sistema.
2. **Given** existem transações de várias categorias, **When** o usuário pergunta pela maior despesa ou pelo gasto de uma categoria específica, **Then** o assistente responde com o valor e a referência correta.
3. **Given** não há dados no período perguntado, **When** o usuário faz a pergunta, **Then** o assistente informa que não há registros naquele período em vez de inventar um número.
4. **Given** uma pergunta ambígua quanto ao período, **When** o assistente responde, **Then** ele deixa claro qual período considerou (ex.: "no mês atual").

---

### Edge Cases

- **Confirmação obrigatória**: nenhuma operação que grave, altere ou apague dados é executada sem uma confirmação explícita do usuário no chat.
- **Ambiguidade de data**: expressões como "ontem", "dia 5", "semana passada" são convertidas para uma data concreta e essa data é mostrada na proposta para conferência.
- **Ambiguidade de tipo**: quando não estiver claro se é receita ou despesa, o assistente pergunta antes de assumir.
- **Categoria inexistente/incerta**: se o assistente não encontrar uma categoria compatível, usa uma categoria padrão/"outros" e sinaliza, permitindo correção.
- **Mensagem fora de escopo**: pedidos que o assistente não sabe executar recebem uma resposta clara sobre o que ele consegue fazer, sem falhar silenciosamente.
- **Arquivo/imagem não suportado ou muito grande**: o assistente informa a limitação em vez de travar.
- **Falha temporária da IA**: se o processamento falhar, o assistente informa o erro e a mensagem/anexo do usuário não é perdida, permitindo tentar de novo.
- **Valores em formato brasileiro**: "1.234,56" é interpretado corretamente como mil duzentos e trinta e quatro reais e cinquenta e seis centavos.
- **Privacidade**: o chat opera sobre os dados da família logada; o assistente nunca expõe dados de fora do escopo do usuário.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema DEVE oferecer uma nova aba/seção de "Chat" acessível a partir da navegação principal, em desktop e mobile, no mesmo padrão das demais seções.
- **FR-002**: O usuário DEVE poder enviar mensagens de texto em linguagem natural e receber respostas do assistente em uma interface conversacional (histórico de mensagens do usuário e do assistente).
- **FR-003**: O assistente DEVE interpretar descrições de transação em linguagem natural e propor uma transação estruturada com os campos do cadastro existente: tipo (receita/despesa), valor, descrição, categoria, data, forma de pagamento, membro responsável (criado por) e número de parcelas; para receitas, a origem.
- **FR-003a**: Quando a mensagem não informar um campo relevante (forma de pagamento, membro responsável, parcelamento e, para receitas, origem), o assistente DEVE perguntar ativamente esse campo antes de apresentar a proposta final, em vez de assumir um default silenciosamente.
- **FR-004**: O sistema DEVE exigir confirmação explícita do usuário antes de gravar, alterar ou remover qualquer dado a partir do chat. O cartão de proposta DEVE oferecer botões de Confirmar e Cancelar, e o sistema DEVE também aceitar confirmação/cancelamento e ajustes por texto livre.
- **FR-005**: Após confirmação, o sistema DEVE registrar a transação de forma consistente com os cadastros existentes, de modo que ela apareça nas demais telas (painel, receita, despesas) do mês correspondente.
- **FR-006**: O usuário DEVE poder ajustar uma proposta antes de confirmar (corrigir valor, categoria, data, tipo ou descrição) por meio de novas mensagens, sem gerar duplicidade.
- **FR-007**: O assistente DEVE pedir os dados faltantes quando a mensagem não contiver informação suficiente, em vez de inventar valores.
- **FR-008**: O usuário DEVE poder anexar imagens (comprovantes, cupons, prints de pagamento) no chat, e o assistente DEVE extrair valor, descrição/estabelecimento e data para propor a transação correspondente.
- **FR-009**: O usuário DEVE poder enviar extratos (com múltiplos lançamentos) no chat, e o assistente DEVE detectar os lançamentos, apresentar um resumo (quantidade e total) e registrá-los em lote após confirmação.
- **FR-010**: Na importação em lote via chat, o sistema DEVE evitar duplicidade de lançamentos já existentes e informar ao usuário quantos foram importados e quantos ignorados.
- **FR-011**: O usuário DEVE poder remover ou ajustar lançamentos individuais de um lote de importação antes de confirmar.
- **FR-012**: O assistente DEVE responder perguntas de consulta sobre os dados financeiros (totais por período, por categoria, maior despesa, entradas/saídas) com valores coerentes com os dados do sistema.
- **FR-013**: Quando não houver dados para uma consulta, o assistente DEVE informar a ausência de registros em vez de fabricar um resultado.
- **FR-014**: O assistente DEVE deixar explícito o período/escopo considerado em respostas de consulta quando houver ambiguidade.
- **FR-015**: O sistema DEVE tratar valores e datas no formato brasileiro (vírgula decimal, "dd/mm", expressões relativas como "hoje"/"ontem").
- **FR-016**: O assistente DEVE informar de forma clara quando um pedido está fora do que ele consegue fazer, ou quando um anexo é inválido/ilegível/não suportado.
- **FR-017**: Em caso de falha de processamento, o sistema DEVE exibir uma mensagem de erro compreensível e preservar a mensagem/anexo do usuário para nova tentativa.
- **FR-018**: O chat DEVE operar exclusivamente sobre os dados da conta/família logada, respeitando as regras de acesso já existentes no sistema.
- **FR-020**: Enquanto a IA processa uma mensagem ou anexo, o sistema DEVE exibir um indicador de "processando" e manter a interface responsiva (sem travar o envio de novas mensagens nem a navegação). Não há meta numérica de latência definida.
- **FR-019**: O sistema DEVE manter o histórico da conversa apenas durante a sessão atual, para que o usuário acompanhe o que foi feito e o assistente preserve o contexto das últimas mensagens; o histórico NÃO é persistido entre sessões nem sincronizado entre dispositivos (ao recarregar ou reabrir, o chat começa vazio). As transações efetivamente criadas permanecem salvas normalmente.

### Key Entities *(include if feature involves data)*

- **Mensagem de Chat**: uma entrada na conversa, com autor (usuário ou assistente), conteúdo textual, eventuais anexos (imagem/arquivo) e data/hora. Pode carregar uma proposta de ação pendente de confirmação.
- **Proposta de Ação**: intenção estruturada derivada pela IA a partir da conversa (ex.: criar transação, importar lote), contendo os campos propostos e o estado (pendente, confirmada, cancelada) — não persiste como dado financeiro até ser confirmada.
- **Transação**: entidade financeira já existente no sistema (tipo receita/despesa, valor, descrição, categoria, data, forma de pagamento, membro responsável/criado por, número de parcelas e, para receitas, origem), reutilizada como destino das ações do chat.
- **Lote de Importação**: conjunto de lançamentos detectados a partir de um extrato, com resumo (quantidade, total) e itens individuais que podem ser ajustados/removidos antes da confirmação.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: O usuário consegue cadastrar uma transação simples por chat (do envio da mensagem à confirmação) em menos de 30 segundos.
- **SC-002**: Em pelo menos 90% das mensagens claras de cadastro (valor + contexto), o assistente propõe a transação com tipo, valor e data corretos sem necessidade de correção.
- **SC-003**: Ao enviar um comprovante legível, o assistente extrai corretamente valor e data em pelo menos 85% dos casos.
- **SC-004**: Em importação de extrato via chat, 100% dos lançamentos já existentes são identificados como duplicados e não são recriados.
- **SC-005**: Respostas a perguntas de consulta batem com os valores exibidos nas telas do sistema em 100% dos casos verificados.
- **SC-006**: Nenhuma gravação, alteração ou exclusão de dados ocorre sem confirmação explícita do usuário (0 casos de gravação automática indevida).
- **SC-007**: O usuário consegue realizar cadastro, envio de comprovante e consulta pelo chat tanto no desktop quanto no mobile.

## Assumptions

- A funcionalidade reutiliza o cadastro de transações, as categorias, o mecanismo de importação/deduplicação de extratos e as regras de acesso já existentes no sistema; não cria um modelo financeiro paralelo.
- O escopo de "coisas que o sistema faz" via chat cobre, nesta feature: cadastrar transações (receita/despesa), importar extratos, ler comprovantes por imagem e responder consultas sobre os dados. Ações de edição/exclusão de transações existentes e configurações do sistema ficam fora do escopo inicial (podem ser incrementadas depois).
- Toda operação de escrita passa por confirmação explícita do usuário antes de ser efetivada (decisão de segurança adotada como padrão).
- Os formatos de comprovante/extrato suportados são imagens e os formatos de arquivo já aceitos pelo importador atual do sistema; formatos além desses ficam fora do escopo inicial.
- O idioma da interação é o português brasileiro, coerente com o restante do aplicativo.
- A entrada do usuário é por texto (e anexos de imagem/arquivo); entrada por voz/áudio nativa fica fora do escopo — o ditado do teclado do dispositivo já atende quem quer "falar".
- Há um único usuário/família logado por vez (login único), conforme o modelo atual do sistema.
- Requer conectividade e disponibilidade do serviço de IA para interpretar mensagens e imagens.
- O histórico do chat existe apenas durante a sessão atual (não é persistido no servidor nem sincronizado entre dispositivos); persistência de conversas fica fora do escopo inicial.
