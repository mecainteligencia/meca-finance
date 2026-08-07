# Phase 1 Data Model: Controle de Compras de Supermercado

Convenção do projeto: schema `public`, `uuid` PK com `extensions.uuid_generate_v4()`, nomes em português snake_case. Valores monetários em `numeric`.

**RLS (aplicado nesta feature)**: as 4 tabelas de compras têm Row Level Security **habilitado**, cada uma com uma política `FOR ALL TO authenticated USING (true) WITH CHECK (true)`. O app faz login único, então o client autenticado (JWT da sessão) acessa normalmente; a anon key pura (sem login) fica bloqueada. Isso difere das tabelas antigas do app (ainda sem RLS — serão atualizadas depois). Rotas de servidor que precisem ignorar RLS devem usar `supabaseAdmin` (service role), conforme padrão do projeto.

## Tabela `compras_produtos` — JÁ CRIADA (seed aplicado)

O catálogo de produtos da lista de compras. Marcado = precisa comprar.

| Coluna | Tipo | Notas |
|--------|------|-------|
| `id` | uuid PK | default `uuid_generate_v4()` |
| `nome` | text NOT NULL | nome amigável exibido |
| `precisa_comprar` | boolean NOT NULL default `false` | marcação da lista; `true` = precisa comprar |
| `created_at` | timestamptz default `now()` | |

- Índice único `compras_produtos_nome_norm_idx` em `lower(btrim(nome))` — impede duplicar produto por nome normalizado (FR-009 / dedup do seed).
- **Estado inicial**: 35 produtos inseridos, todos `precisa_comprar = false`.
- **Remoção com histórico (FR-011)**: adicionar coluna `ativo boolean NOT NULL default true` e ocultar produtos com `ativo = false` na lista, preservando os itens de compra associados. (Ver task de migração.)

## Tabela `compras` (nova) — evento de compra

| Coluna | Tipo | Notas |
|--------|------|-------|
| `id` | uuid PK | |
| `data` | date NOT NULL | data da compra (base para agrupamento mensal) |
| `origem` | text NOT NULL default `'cupom'` | check `origem in ('cupom','manual')` |
| `total` | numeric | total da compra (soma dos itens; informativo) |
| `chave_nfe` | text UNIQUE nullable | chave de acesso da NFC-e; evita registrar o mesmo cupom 2x |
| `created_at` | timestamptz default `now()` | desempate de "último valor" quando `data` empata |

Relações: 1 `compras` → N `compras_itens`.

## Tabela `compras_itens` (nova) — linha de item comprado

| Coluna | Tipo | Notas |
|--------|------|-------|
| `id` | uuid PK | |
| `compra_id` | uuid NOT NULL FK → `compras.id` | ON DELETE CASCADE |
| `produto_id` | uuid FK → `compras_produtos.id` | ON DELETE SET NULL (preserva histórico se produto sumir) |
| `valor` | numeric NOT NULL | valor pago no item |
| `quantidade` | numeric nullable | opcional (foco é valor, não estoque) |
| `nome_cupom` | text nullable | texto do item como veio no cupom (base do aprendizado) |
| `created_at` | timestamptz default `now()` | |

Regras derivadas:
- **Último valor gasto do produto** = `compras_itens` do produto ordenado por `compras.data desc, compras.created_at desc`, primeiro registro (FR-004; empate = mais recentemente registrado).
- **Histórico por mês do produto** = itens do produto agrupados por `date_trunc('month', compras.data)`; dentro de cada mês, listar cada item (data + valor) e o subtotal do mês (FR-005).
- **Total mensal de supermercado** = soma de `compras_itens.valor` por mês de `compras.data` (FR-006).

## Tabela `compras_apelidos` (nova) — aprendizado item→produto

| Coluna | Tipo | Notas |
|--------|------|-------|
| `id` | uuid PK | |
| `texto_cupom` | text NOT NULL UNIQUE | texto do item no cupom (normalizado: `lower(btrim(...))`) |
| `produto_id` | uuid NOT NULL FK → `compras_produtos.id` | ON DELETE CASCADE |
| `created_at` | timestamptz default `now()` | |

- Ao confirmar uma conferência, para cada item com `nome_cupom` resolvido a um produto, faz `upsert` em `compras_apelidos` (FR-009b).
- No próximo parse, os itens cujo `texto_cupom` já existe são casados direto, sem depender da IA.

## Fluxo de estados

- **Produto**: criado (desmarcado) → marcado/desmarcado (toggle `precisa_comprar`) → opcional inativado (`ativo=false`, some da lista, histórico preservado).
- **Compra**: rascunho em conferência (só na UI, não persistido) → confirmada (insere `compras` + `compras_itens`, faz upsert de `compras_apelidos`, cria produtos novos quando o usuário escolher "adicionar"). Idempotência por `chave_nfe`.
