# Phase 0 Research: Controle de Compras de Supermercado

Não restaram marcadores `NEEDS CLARIFICATION` no spec (resolvidos na sessão de clarify). Este documento consolida as decisões técnicas.

## Decisão 1 — Entrada da NFC-e (QR Code / link)

- **Decisão**: O usuário fornece o link da NFC-e (obtido pelo QR Code do cupom). Uma rota de servidor busca a página pública da SEFAZ do estado e extrai o conteúdo textual.
- **Rationale**: O QR Code da NFC-e codifica uma URL de consulta pública (chave de acesso). Buscar essa URL dá os itens oficiais sem depender de login/credenciais. Precisa ser server-side (evita CORS do browser e mantém a lógica no backend).
- **Alternativas consideradas**:
  - Foto do cupom + OCR/IA: menos preciso; descartado como entrada principal (fica só o registro manual como fallback — FR-015).
  - Coleta agendada no portal da SEFAZ: exigiria credenciais gov.br e scraping frágil por estado — marcado como Fora de Escopo (v1) no spec.

## Decisão 2 — Extração dos itens (parsing)

- **Decisão**: Enviar o texto/HTML da página da NFC-e para a IA já configurada (`getAIConfig`), pedindo um JSON com `data`, `total` e lista de itens (`nome_cupom`, `valor`, `quantidade`). Mesmo padrão de `src/app/api/read-image/route.ts`.
- **Rationale**: O layout da página de consulta varia por estado; a IA generaliza sem parser específico por SEFAZ. Reusa infraestrutura, zero dependência nova.
- **Alternativas consideradas**: Parser HTML dedicado (cheerio/regex) por estado — mais código e quebra a cada mudança de layout. Descartado (YAGNI).

## Decisão 3 — Correspondência item→produto e aprendizado

- **Decisão**: Na mesma chamada de IA, passar a lista de produtos existentes e pedir uma sugestão de `produto_id` por item. Antes de chamar a IA, aplicar as associações já aprendidas (tabela `compras_apelidos`: `texto_cupom` → `produto_id`) para casar direto os itens conhecidos. Itens sem sugestão ficam com campo para o usuário escolher/adicionar produto; ao confirmar, a associação é salva.
- **Rationale**: Combina match determinístico (apelidos aprendidos, barato e exato) com sugestão da IA para itens novos. Aprendizado incremental reduz correções ao longo do tempo (FR-009a/009b).
- **Alternativas consideradas**: Embeddings/similaridade vetorial — exagero para o volume familiar. Match só por nome normalizado — não cobre abreviações do cupom.

## Decisão 4 — Modelo de dados e "último valor gasto"

- **Decisão**: Três tabelas de histórico além de `compras_produtos`: `compras` (evento), `compras_itens` (linha), `compras_apelidos` (aprendizado). "Último valor gasto" = item mais recente do produto por `compras.data` (empate → registro mais recente). Total mensal = soma de `compras_itens.valor` (ou `compras.total`) por mês-calendário de `compras.data`.
- **Rationale**: Normalização simples e suficiente; permite histórico por produto e por mês sem redundância. Preserva histórico mesmo removendo produto da lista (soft delete — ver data-model).
- **Alternativas consideradas**: Guardar "último valor" desnormalizado no produto — evita recalcular, mas cria risco de inconsistência; recálculo é barato no volume esperado. Descartado.

## Decisão 5 — Persistência e acesso

- **Decisão**: CRUD da lista e gravação da compra direto no client via Supabase anon (padrão de `receitas/page.tsx`). Só o parse da NFC-e passa por rota de servidor.
- **Rationale**: RLS está desabilitado nas tabelas do app (login único); seguir o padrão existente evita rotas de API desnecessárias.
- **Nota de segurança**: As tabelas novas ficam sem RLS, coerentes com o restante do app, mas expostas à anon key. Endurecer com RLS é uma decisão do usuário (fora do escopo desta feature).
