# Research: Aba de Chat com IA

**Phase 0** — decisões técnicas e reuso. Nenhum item de "NEEDS CLARIFICATION" restante (o spec foi esclarecido antes do plano).

## D1 — Camada de IA: reutilizar `src/lib/config.ts`

- **Decisão**: usar `getAIConfig()` + `buildAIHeaders()` e chamar `POST {baseUrl}/chat/completions` (formato OpenAI), como já fazem `/api/chat`, `/api/read-image`, `/api/detect-duplicates`.
- **Rationale**: já provê chave via env/servidor (nunca exposta ao browser), suporte a OpenRouter e Google AI, e tratamento de erro por status. Zero dependência nova.
- **Alternativas rejeitadas**: SDK Anthropic/OpenAI dedicado (dependência desnecessária, quebraria o padrão do repo); function-calling nativo do provedor (nem todo modelo configurável suporta — usar JSON estruturado no prompt é mais portátil).

## D2 — Orquestração de intenção (`/api/assistant`)

- **Decisão**: uma única rota que recebe o histórico da conversa + contexto financeiro e retorna **ou** uma resposta textual (pergunta) **ou** uma proposta de transação estruturada. A classificação é feita pedindo ao modelo um JSON com `tipo` (`resposta` | `proposta_transacao` | `precisa_info`) e o payload correspondente.
- **Rationale**: cobre US1 (cadastro por texto) e US4 (perguntas) numa só ida à IA; evita duas chamadas/roundtrips. Segue o padrão de "responda só JSON" já usado em `/api/read-image`.
- **Alternativas rejeitadas**: rota separada por intenção (mais roundtrips, mais código). O orquestrador **reaproveita** o system prompt de contexto financeiro do `/api/chat`, mas é **aditivo**: `/api/chat` permanece intacto porque já é consumido pelo `AIChatPanel.tsx` (painel flutuante do dashboard) — não remover.
- **Nota de reuso de UI (C1)**: já existe `src/components/Dashboard/AIChatPanel.tsx`, um chat de IA sobre `/api/chat`. O novo `ChatView` deve **extrair e reaproveitar** seu padrão de lista+scroll+envio+sugestões (via `apiFetch`) em vez de recriar do zero, evitando duas superfícies de chat divergentes.
- **Nota de robustez**: modelos "grátis" podem errar o JSON. Reusar a extração tolerante a markdown já presente em `read-image` (`content.match(/```json ... ``` | { ... }/)`). Em falha de parse → `tipo: 'resposta'` com pedido de reformulação (FR-016/FR-017), preservando a mensagem do usuário.

## D3 — Campos faltantes perguntados ativamente (FR-003a)

- **Decisão**: o payload `proposta_transacao` inclui `camposFaltando: string[]`. Quando não vazio, a UI mostra o cartão em estado "incompleto" e o assistente pergunta os campos pendentes (forma de pagamento, membro responsável, parcelas; origem p/ receita) antes de habilitar o Confirmar.
- **Rationale**: implementa a decisão de clarificação (perguntar em vez de assumir default). Campos objetivos (método, membro, origem) casam com listas já carregadas do banco → seleção rápida via chips/dropdown no cartão.
- **Alternativas rejeitadas**: defaults silenciosos (rejeitado na clarificação); formulário completo (contraria o valor "sem preencher campo a campo").

## D4 — Imagem (comprovante) → proposta: reutilizar `/api/read-image`

- **Decisão**: anexo de imagem no chat chama a rota existente `/api/read-image`, que já retorna `{descricao, valor, data, tipo, categoria_sugerida, precisa_categoria, metodo_sugerido, confianca, observacoes}`. Mapear esse resultado para o mesmo cartão de proposta do D2.
- **Rationale**: US2 já está praticamente pronta no backend. Reuso puro.
- **Alternativas rejeitadas**: nova rota de visão (duplicação).

## D5 — Extrato em lote (`/api/parse-extrato`)

- **Decisão**: nova rota que aceita imagem (base64) **ou** texto colado e retorna **array** de lançamentos `{descricao, valor, data, tipo}`. Reaproveita `getAIConfig`/`buildAIHeaders` e o parser tolerante de JSON. Para CSV, reutilizar `csvImport.ts` (parser determinístico, sem IA) no client.
- **Rationale**: `read-image` retorna 1 item; extrato precisa de N. Rota dedicada evita sobrecarregar/entortar o contrato de `read-image` (que tem outros consumidores).
- **Alternativas rejeitadas**: estender `read-image` com `modo:'lote'` (muda contrato de rota com consumidor existente — risco); parser 100% determinístico para imagem (inviável sem OCR próprio).

## D6 — Confirmação e gravação (client-side, reuso do caminho do `TransactionForm`)

- **Decisão**: `src/lib/chatActions.ts` expõe `inserirTransacao(proposta)` e `inserirLote(propostas)` que montam os `registros` no mesmo shape do `TransactionForm` (`descricao, valor, data_transacao, data_fatura, categoria_id, metodo_pagamento_id, criado_por, origem_receita_id, parcela_*`) e fazem `supabase.from('transacoes').insert(...)`. Parcelamento reusa a mesma lógica de rateio de centavos.
- **Rationale**: mantém consistência de gravação com o resto do app (FR-005) sem duplicar regra de negócio. Confirmação híbrida: botões no cartão disparam esses helpers; texto "confirmar/cancelar" também.
- **Alternativas rejeitadas**: gravar via nova rota server-side (o app já grava transações client-side com RLS ativo — manter padrão). Extrair a lógica de insert do `TransactionForm` para o helper e ambos consumirem (refactor mínimo e opcional).

## D7 — Dedup do lote: reutilizar hash de `csvImport.ts` + `/api/detect-duplicates`

- **Decisão**: no lote, carregar `Set` de `hash_importacao` existentes (como o `ImportWizard`), gerar `fingerprint#ordinal` para cada lançamento e marcar duplicados (idempotente). Opcionalmente refinar com `/api/detect-duplicates` (fuzzy) para itens sem hash igual mas suspeitos. Gravar com `hash_importacao` preenchido.
- **Rationale**: atende FR-010 (não duplicar, informar quantos importados/ignorados) reusando a mecânica testada do importador.
- **Alternativas rejeitadas**: dedup só por IA (não determinístico); ignorar dedup (viola FR-010).

## D8 — Histórico do chat: sessão apenas (FR-019)

- **Decisão**: estado React (`useState`) no `ChatView`; nada gravado no banco nem em `localStorage`. Recarregar zera a conversa.
- **Rationale**: decisão de clarificação (só sessão). Menos superfície de armazenamento/privacidade; zero migração.
- **Alternativas rejeitadas**: persistir em tabela `chat_mensagens` (fora de escopo); `localStorage` (a clarificação escolheu "só sessão", não "por dispositivo").

## D9 — Contexto financeiro para perguntas

- **Decisão**: a página `/chat` carrega o mesmo resumo/transações do mês (como o dashboard já faz) e envia ao `/api/assistant`, que reaproveita o system prompt de contexto de `/api/chat`.
- **Rationale**: respostas coerentes com as telas (FR-012/SC-005) sem nova agregação.
- **Alternativas rejeitadas**: o servidor recomputar tudo do banco a cada pergunta (mais lento; o client já tem os dados do mês selecionado).

## D10 — Navegação (FR-001)

- **Decisão**: adicionar item "Chat" (ícone `MessageCircle` do `lucide-react`) ao array de links em `Sidebar.tsx` e `MobileNav.tsx`.
- **Rationale**: padrão idêntico às demais abas; mínimo esforço.
