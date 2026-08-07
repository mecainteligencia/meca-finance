# Feature Specification: Personalização do Sistema (Nome e Logo)

**Feature Branch**: `005-personalizacao`

**Created**: 2026-07-09

**Status**: Draft

**Input**: User description: "Personalização do sistema: nome do sistema, nome das pessoas (dois nomes exibidos na Sidebar) e ícone/logo custom via upload, salvos na tabela configuracoes"

## Clarifications

### Session 2026-07-09

- Q: O escopo cobre o ícone do PWA (manifest, favicon, ícone de instalação)? → A: Não. Fora de escopo nesta feature. O ícone customizado é exibido apenas dentro da interface do app (Sidebar/menu). Ícone de instalação do PWA continua sendo o arquivo estático atual.
- Q: O "nome das pessoas" é um texto livre ou dois nomes separados? → A: Dois campos distintos (nome 1 e nome 2), pois a interface hoje destaca o segundo nome com uma cor diferente do primeiro. Um campo único de texto livre não permite reproduzir esse destaque de forma confiável.
- Q: Onde a personalização é armazenada e quem pode alterá-la? → A: Na tabela já existente `configuracoes` (chave-valor), acessível a qualquer usuário autenticado do app — não há múltiplos perfis/permissões distintos neste sistema (login único familiar).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Customizar nome do sistema e nomes exibidos (Priority: P1)

Como usuário do app, quero definir o nome do sistema e os dois nomes exibidos no menu lateral, para que o app reflita a identidade da minha família em vez do nome padrão de fábrica.

**Why this priority**: É a personalização mais simples e visível, sem depender de upload de imagem. Sozinha já entrega o valor de "isto é o meu app, com o meu nome".

**Independent Test**: Abrir a tela de configurações, alterar os dois nomes exibidos, salvar, e verificar que o menu lateral (e o menu mobile, se aplicável) passa a mostrar os novos nomes imediatamente, inclusive após recarregar a página.

**Acceptance Scenarios**:

1. **Given** a tela de configurações aberta na aba de personalização, **When** o usuário preenche os dois campos de nome e salva, **Then** o menu lateral passa a exibir os novos nomes no lugar dos valores padrão.
2. **Given** nomes personalizados já salvos, **When** o usuário recarrega o app ou reabre em outro dispositivo, **Then** os nomes personalizados continuam sendo exibidos (persistência compartilhada, não local ao navegador).
3. **Given** nenhuma personalização foi feita ainda, **When** o app é aberto pela primeira vez, **Then** os valores padrão atuais ("Pessoa 1" / "Pessoa 2") continuam sendo exibidos sem exigir configuração prévia.

---

### User Story 2 - Customizar o ícone/logo exibido no menu (Priority: P2)

Como usuário do app, quero enviar uma imagem para usar como logo no menu lateral, para substituir a identidade visual padrão por algo próprio da família.

**Why this priority**: Complementa a US1 com personalização visual, mas depende de upload de arquivo e tratamento de imagem — mais custoso que texto, por isso vem depois.

**Independent Test**: Na tela de configurações, selecionar uma imagem do dispositivo, ver a pré-visualização, salvar, e verificar que o menu lateral passa a exibir essa imagem no lugar (ou ao lado) do nome textual.

**Acceptance Scenarios**:

1. **Given** a aba de personalização aberta, **When** o usuário seleciona uma imagem, **Then** uma pré-visualização da imagem é exibida antes de salvar.
2. **Given** uma imagem selecionada e salva, **When** o usuário volta para qualquer tela do app, **Then** o menu lateral exibe a imagem personalizada.
3. **Given** uma imagem já personalizada, **When** o usuário remove a personalização (ou envia uma nova imagem), **Then** o menu volta a exibir o texto padrão (ou passa a exibir a nova imagem, respectivamente).
4. **Given** o usuário seleciona um arquivo muito grande ou em formato não suportado, **When** tenta salvar, **Then** o sistema informa o problema em vez de falhar silenciosamente ou travar o navegador.

---

### Edge Cases

- O que acontece se o usuário salvar um nome de sistema vazio? O sistema deve manter o valor anterior ou reverter ao padrão, nunca exibir um menu em branco.
- Como o sistema se comporta se a imagem enviada for muito grande (foto de celular sem compressão)? Deve ser reduzida automaticamente antes de salvar, sem exigir que o usuário edite a imagem manualmente.
- O que acontece se dois usuários da família alterarem a personalização quase ao mesmo tempo? A última gravação prevalece (sem necessidade de resolução de conflito, dado o uso familiar de baixa concorrência).
- O que exibir enquanto a personalização ainda está carregando na primeira renderização? Os valores padrão, para evitar um menu vazio ou com "flash" de erro.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST permitir que o usuário defina um nome de sistema customizado, com um valor padrão pré-definido quando nenhuma personalização existir.
- **FR-002**: O sistema MUST permitir que o usuário defina dois nomes de exibição (nome 1 e nome 2) que substituem os valores padrão atualmente fixos no menu lateral.
- **FR-003**: O sistema MUST permitir o upload de uma imagem para uso como logo/ícone exibido no menu lateral.
- **FR-004**: O sistema MUST reduzir/normalizar a imagem enviada antes de persisti-la, para evitar armazenar arquivos excessivamente grandes.
- **FR-005**: O sistema MUST persistir nome do sistema, nomes de exibição e logo de forma compartilhada entre sessões e dispositivos (não apenas local ao navegador).
- **FR-006**: O sistema MUST exibir os valores padrão atuais quando nenhuma personalização tiver sido salva ainda.
- **FR-007**: O sistema MUST refletir qualquer personalização salva no menu lateral (Sidebar) e, se existirem nomes/ícone equivalentes lá, no menu de navegação mobile.
- **FR-008**: O sistema MUST informar ao usuário quando um upload de imagem falhar (formato não suportado ou erro de leitura), sem travar a interface.
- **FR-009**: A personalização de nome/logo NÃO precisa alterar o ícone de instalação do PWA, o favicon do navegador, ou o manifest do aplicativo — esses permanecem com os valores estáticos atuais.

### Key Entities

- **Configuração de Personalização**: registro de chave-valor (reaproveitando a entidade de configurações já existente no sistema) contendo o nome do sistema, os dois nomes de exibição e a imagem do logo (como dado embutido, sem arquivo separado em armazenamento externo).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: O usuário consegue alterar nome do sistema, os dois nomes de exibição e o logo, e ver o resultado refletido no menu em menos de 1 minuto, sem sair da tela de configurações.
- **SC-002**: 100% dos usuários que nunca personalizaram o app veem os valores padrão atuais, sem tela em branco ou erro.
- **SC-003**: Uma foto tirada diretamente por celular (sem edição prévia) pode ser enviada como logo sem erro de tamanho de arquivo.
- **SC-004**: A personalização salva por um usuário é visível para qualquer outro membro da família que acesse o app, sem necessidade de reconfigurar por dispositivo.

## Assumptions

- O sistema tem login único familiar (conforme já documentado no projeto), então não há necessidade de personalização por perfil de usuário — é uma configuração global do app.
- O volume de acesso é baixo (uso doméstico), então armazenar a imagem como dado embutido na tabela de configurações é aceitável em vez de um serviço de armazenamento de arquivos dedicado.
- O ícone de instalação do PWA, o favicon e o manifest do aplicativo são explicitamente fora de escopo (ver Clarifications) — qualquer personalização ali seria uma feature futura separada, com implicações e custos próprios (cache de navegador, reinstalação do PWA).
- O comportamento visual atual do menu lateral, onde o segundo nome recebe um destaque de cor diferente do primeiro, é preservado — por isso dois campos de nome em vez de um texto livre único.
