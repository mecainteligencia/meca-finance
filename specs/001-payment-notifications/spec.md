# Feature Specification: Notificações de Pagamento

**Feature Branch**: `001-payment-notifications`

**Created**: 2026-07-03

**Status**: Draft

**Input**: User description: "Notificações de pagamento no PWA instalado: notificação push um dia antes e no dia do vencimento de contas a pagar, com horário de envio configurável pelo usuário"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Receber lembrete de pagamento (Priority: P1)

Como usuário com o aplicativo instalado no celular, quero receber uma notificação um dia antes e outra no dia do vencimento de cada conta a pagar, para nunca esquecer um pagamento.

**Why this priority**: É o valor central da feature — evitar atraso de contas. Sem isso, nada mais faz sentido.

**Independent Test**: Cadastrar uma conta com vencimento amanhã, aguardar o horário configurado e verificar que a notificação "vence amanhã" chega; no dia seguinte, verificar a notificação "vence hoje".

**Acceptance Scenarios**:

1. **Given** uma conta a pagar com vencimento em D, **When** chega o horário de notificação do dia D-1, **Then** o usuário recebe uma notificação informando que a conta vence amanhã, com nome e valor.
2. **Given** uma conta a pagar com vencimento em D, **When** chega o horário de notificação do dia D, **Then** o usuário recebe uma notificação informando que a conta vence hoje, com nome e valor.
3. **Given** uma conta já marcada como paga antes do vencimento, **When** chega o horário de notificação, **Then** nenhuma notificação é enviada para essa conta.
4. **Given** o usuário toca na notificação, **When** o app abre, **Then** ele é levado à visualização da conta/transações correspondente.

---

### User Story 2 - Ativar notificações no app instalado (Priority: P2)

Como usuário, ao instalar/usar o app no celular, quero conceder permissão de notificações de forma clara, para começar a receber os lembretes.

**Why this priority**: Pré-requisito técnico e de consentimento para a US1 funcionar; é uma etapa única de onboarding.

**Independent Test**: Em um dispositivo sem permissão concedida, acionar a ativação nas configurações e verificar que o sistema pede permissão e registra o dispositivo.

**Acceptance Scenarios**:

1. **Given** o app instalado sem permissão de notificação, **When** o usuário ativa notificações nas configurações, **Then** o sistema solicita a permissão do dispositivo e, se concedida, confirma a ativação.
2. **Given** permissão negada no dispositivo, **When** o usuário tenta ativar, **Then** o sistema informa que a permissão está bloqueada e orienta como desbloquear nas configurações do aparelho.

---

### User Story 4 - Silenciar notificações no meu aparelho (Priority: P2)

Como usuário, quero poder marcar no meu dispositivo que não quero receber notificações, sem que isso desative o recebimento no aparelho da minha esposa (e vice-versa).

**Why this priority**: Cada pessoa usa o próprio celular; um não pode silenciar o outro. É requisito explícito e afeta o modelo de dados (opt-out por dispositivo, não global).

**Independent Test**: Com dois aparelhos ativos, desativar no aparelho A e disparar um lembrete: A não recebe, B recebe.

**Acceptance Scenarios**:

1. **Given** dois dispositivos com notificações ativas, **When** o usuário desativa no dispositivo A, **Then** no próximo envio o dispositivo A não recebe e o dispositivo B recebe normalmente.
2. **Given** um dispositivo desativado, **When** o usuário reativa nas configurações, **Then** ele volta a receber sem precisar refazer a permissão do aparelho.

---

### User Story 3 - Configurar horário das notificações (Priority: P3)

Como usuário, quero definir em que horário do dia recebo os lembretes (ex.: 08:00), em um local de configurações do sistema.

**Why this priority**: Personalização que melhora a experiência, mas um horário padrão razoável já entrega valor nas US1/US2.

**Independent Test**: Alterar o horário nas configurações para daqui a poucos minutos e verificar que a notificação do dia chega no novo horário.

**Acceptance Scenarios**:

1. **Given** o horário configurado como 08:00, **When** o usuário altera para 20:00, **Then** as próximas notificações são enviadas às 20:00 (horário local do usuário).
2. **Given** nenhum horário configurado, **When** as notificações são ativadas, **Then** o sistema usa um horário padrão (09:00) visível nas configurações.

---

### Edge Cases

- Conta paga entre a notificação de D-1 e o dia D: a notificação do dia D não deve ser enviada.
- Várias contas vencendo no mesmo dia: enviar uma notificação agrupada listando as contas (evitar spam).
- Usuário altera o horário depois que a notificação do dia já foi enviada: não reenviar no mesmo dia.
- Conta com vencimento no dia do cadastro: enviar apenas a notificação de "vence hoje" se ainda não passou o horário configurado.
- Dispositivo offline no horário de envio: a notificação deve ser entregue quando o dispositivo voltar a ficar online (comportamento padrão de push).
- Permissão de notificação revogada no aparelho: o sistema deve refletir o estado nas configurações e parar de tentar enviar para aquele dispositivo.
- Parcelas de compras parceladas com vencimento na data: entram na regra como qualquer conta a pagar.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST enviar uma notificação push um dia antes do vencimento de cada conta a pagar não quitada.
- **FR-002**: O sistema MUST enviar uma notificação push no dia do vencimento de cada conta a pagar não quitada.
- **FR-003**: As notificações MUST conter a descrição da conta e o valor a pagar; ao tocar, o app abre na área correspondente.
- **FR-004**: O sistema MUST NOT notificar contas já marcadas como pagas no momento do envio.
- **FR-005**: O usuário MUST poder ativar/desativar as notificações **no seu próprio dispositivo**, em uma tela de configurações do app.
- **FR-005a**: Desativar as notificações em um dispositivo MUST NOT afetar os demais dispositivos — cada pessoa (no seu aparelho) controla o próprio recebimento de forma independente.
- **FR-006**: O usuário MUST poder definir o horário do dia em que as notificações são enviadas, com padrão 09:00 (horário local).
- **FR-007**: O sistema MUST persistir a preferência de horário e o estado de ativação, aplicando-os a todos os envios futuros.
- **FR-008**: O sistema MUST agrupar em uma única notificação as contas que vencem no mesmo dia, quando houver mais de uma.
- **FR-009**: O sistema MUST solicitar a permissão de notificação do dispositivo no momento da ativação e tratar a negação com orientação ao usuário.
- **FR-010**: O sistema MUST enviar cada notificação no máximo uma vez por conta por gatilho (D-1 e D), mesmo com múltiplos acessos ao app.

### Key Entities

- **Conta a pagar**: transação de despesa com data de vencimento e estado (paga/pendente); já existe no sistema.
- **Horário de notificação**: preferência **global da conta** — o horário do dia em que os lembretes são enviados (padrão 09:00). Não inclui estado de ativação.
- **Dispositivo inscrito**: registro do celular/navegador autorizado a receber push, vinculado à conta/app (sem associação a um usuário específico), com estado **ativo/inativo por dispositivo** (o opt-out da US4) e passível de expiração/revogação. A ativação é uma propriedade deste registro, não uma preferência global.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% das contas pendentes com vencimento em D geram notificação em D-1 e em D, no horário configurado (tolerância de ±15 minutos).
- **SC-002**: Nenhuma notificação é enviada para contas já pagas (0 falsos positivos em teste com 20 contas mistas).
- **SC-003**: O usuário consegue ativar as notificações e definir o horário em menos de 1 minuto, sem instrução externa.
- **SC-004**: Nenhuma conta recebe notificação duplicada para o mesmo gatilho no mesmo dia.

## Assumptions

- O opt-out (ativar/desativar recebimento) é **por dispositivo**: cada aparelho tem a própria assinatura push e o próprio estado ativo/inativo. Como cada pessoa usa o próprio celular, isso realiza o controle por pessoa sem depender de contas de usuário separadas (funciona tanto com login compartilhado quanto com logins distintos).
- O **horário** de envio é uma preferência global da conta (compartilhado). Horário por pessoa está fora do escopo v1.
- "Contas a pagar" são as transações de despesa com data de vencimento futura e não marcadas como pagas, incluindo parcelas de compras parceladas.
- O horário configurado é interpretado no fuso horário do Brasil (America/Sao_Paulo).
- O envio ocorre via push mesmo com o app fechado, desde que o dispositivo tenha permissão concedida e conexão em algum momento após o horário de envio.
- Notificações no navegador desktop podem funcionar como bônus, mas o alvo é o app instalado no celular (Android; iOS exige o app adicionado à tela de início).
- Contas vencidas e não pagas em dias anteriores não geram notificações retroativas nesta versão (apenas D-1 e D).
