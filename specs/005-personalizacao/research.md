# Phase 0 Research: Personalização do Sistema

Nenhum `NEEDS CLARIFICATION` restou no Technical Context — as decisões abaixo já foram validadas contra o código-fonte existente durante a revisão do plano original (que propunha `saveGeneralConfig()` com `supabaseAdmin` a partir de um client component, e um `icon.tsx`/manifest dinâmico via base64). Documentando aqui as decisões e por que as alternativas do plano original foram rejeitadas.

## Decisão 1: Persistência via client anon key, não `supabaseAdmin`

- **Decision**: Ler e gravar as chaves de personalização em `configuracoes` diretamente do client, usando o mesmo client (`@/lib/supabase`, anon key) que `AIConfigForm.tsx` já usa em `src/components/Gerenciar/AIConfigForm.tsx:91` (select) e `:124` (upsert).
- **Rationale**: `supabaseAdmin` (service role) só deve ser importado em código server-side — é isso que o memory [[rls-service-role]] do projeto documenta. `src/lib/config.ts` hoje importa `supabaseAdmin` no topo do arquivo; se `saveGeneralConfig()` fosse adicionada lá e chamada de um formulário `'use client'`, o import quebraria o bundle client ou vazaria a service role key. Nome do sistema, nomes de exibição e logo não são segredo — não há motivo para bypassar RLS.
- **Alternatives considered**: Criar uma Server Action ou Route Handler que usa `supabaseAdmin` para o upsert. Rejeitado por ser código adicional (handler + fetch client-side) para resolver um problema que RLS já resolve de graça, seguindo o mesmo padrão que o resto do app usa para configuração.
- **Correção pós-auditoria (2026-07-09)**: esta decisão presumiu, sem verificar o banco, que `configuracoes` já tinha RLS habilitado (repetindo uma afirmação da memória do projeto que não era mais verdadeira para esta tabela especificamente). Uma auditoria de segurança pediu para checar direto no Postgres e revelou `relrowsecurity = false` e grants totais de CRUD para `anon` — ou seja, qualquer pessoa com a chave anon pública podia ler/escrever qualquer linha via REST API do Supabase, sem nunca passar pelo app, incluindo `ai_api_key` já armazenada na mesma tabela antes desta feature. A decisão de usar client anon + upsert (em vez de `supabaseAdmin`) continua correta — o problema não era a escolha do client, era a tabela nunca ter recebido RLS. Corrigido com `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` + policy `FOR ALL TO authenticated USING (true) WITH CHECK (true)`, aplicada nesta mesma sessão.

## Decisão 2: Reuso de `fileParaBase64()` para o upload de imagem

- **Decision**: Chamar `fileParaBase64()` de `src/lib/imagem.ts` para converter e normalizar a imagem selecionada, em vez de escrever um novo `FileReader`/`canvas`.
- **Rationale**: A função já existe, já resolve HEIC de iPhone, já redimensiona para no máximo 1600px e já lida com erro de normalização caindo para o arquivo original. É exatamente o requisito de FR-004 (reduzir/normalizar antes de persistir) e FR-008 (informar falha de upload) sem escrever uma linha de canvas nova.
- **Alternatives considered**: Nova função dedicada com um teto de resolução menor (ex.: 512px, já que é um logo pequeno). Se o tamanho do base64 de 1600px se mostrar grande demais na prática, considerar passar um parâmetro de tamanho máximo a mais para `fileParaBase64()` — mas isso é uma otimização a validar depois de medir, não uma decisão a priori (YAGNI).

## Decisão 3: Dois campos de nome, não um texto livre

- **Decision**: `nomePessoa1` e `nomePessoa2` como chaves separadas em vez de uma única `nomePessoas: string`.
- **Rationale**: `Sidebar.tsx:59-62` renderiza dois `<span>` com estilos diferentes — o segundo tem `color: '#B5ED7A'` (verde de destaque). Um campo de texto único exigiria heurística de split (`.split(' ')`) que quebra com sobrenomes compostos. Resolvido na clarificação de spec (Q2).
- **Alternatives considered**: Um campo único + separador. Rejeitado por fragilidade e por já ter sido descartado na sessão de clarificação da spec.

## Decisão 4: Sidebar via `useEffect` client-side, sem Context/SSR novo

- **Decision**: `Sidebar.tsx` (já `'use client'`) busca a config num `useEffect`, com os valores padrão como estado inicial.
- **Rationale**: Menor mudança possível — o componente já é client, já tem esse padrão de fetch em outros lugares do app. Adicionar um `AppConfigContext` ou buscar via `generateMetadata`/SSR no `layout.tsx` (opção que o plano original deixava em aberto com "OU") tornaria o layout raiz inteiro dinâmico só para popular dois nomes num menu — custo permanente para um ganho que não existe (usuário não nota um flash de texto padrão por uma fração de segundo).
- **Alternatives considered**: Server-side fetch no `layout.tsx` root. Rejeitado: tira o app inteiro do render estático, adiciona uma query de banco a cada navegação, para resolver um problema que não incomoda ninguém.

## Decisão 5: PWA/manifest/favicon fora de escopo

- **Decision**: Nenhuma mudança em `public/manifest.json`, `src/app/layout.tsx` (metadata/ícones) ou criação de `icon.tsx`.
- **Rationale**: `icons[].src` no manifest não aceita `data:` URI de forma confiável em todos os browsers — risco real de quebrar a instalabilidade do PWA que hoje funciona. Ícone de PWA só é lido na instalação; quem já instalou não veria a troca. Um `icon.tsx` com `ImageResponse` (Satori) para renderizar um PNG que já é PNG é redundante. Formalizado como FR-009 na spec.
- **Alternatives considered**: Ícone de PWA customizável via Supabase Storage com URL estável. Viável tecnicamente, mas é outra feature (introduz Storage, outro custo, outro teste de instalação) — não empacotar aqui.
