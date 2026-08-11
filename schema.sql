-- ============================================================
-- Financeiro — Schema completo do Supabase PostgreSQL
--
-- Gerado em 2026-07-30 por introspecção direta do banco de produção
-- (substitui schema.sql / schema_v2.sql / schema_v3.sql / schema_completo.sql /
-- schema_v4_rls.sql / schema_v5_transferencia_termos_rls.sql — aqueles
-- arquivos ficaram incompletos ao longo do tempo, faltando tabelas criadas
-- ad-hoc em sessões posteriores).
--
-- COMO USAR: crie um projeto novo em https://supabase.com, abra o SQL
-- Editor e rode este arquivo inteiro, uma vez. É idempotente (seguro
-- rodar de novo). Depois disso:
--   1. Configure as variáveis de ambiente (ver .env.local.example).
--   2. Crie seu usuário em Authentication > Users > Add user (o app usa
--      login por email/senha, sem tela de cadastro — é intencional para
--      um app de uso familiar, não público).
--   3. Rode o app e cadastre suas próprias categorias e métodos de
--      pagamento pela tela de Configurações — este script cria só a
--      estrutura, sem dados de exemplo.
--
-- gen_random_uuid() já vem habilitado por padrão em todo projeto Supabase
-- (extensão pgcrypto pré-instalada). Se estiver rodando em outro Postgres
-- e a função não existir, rode antes: create extension if not exists pgcrypto;
--
-- ------------------------------------------------------------
-- AO ALTERAR ESTE ARQUIVO, lembre de quem já rodou uma versão anterior:
-- ele roda o arquivo de novo e espera receber a novidade.
--
--   Tabela nova ....... automático (create table if not exists)
--   Índice novo ....... automático (create index if not exists)
--   Política de RLS ... automático (o bloco DO recria todas)
--   COLUNA nova ....... NÃO chega. Escreva também:
--                       alter table X add column if not exists ...
--   CHECK alterado .... NÃO chega. Escreva também:
--                       alter table X drop constraint if exists ...;
--                       alter table X add constraint ... check (...);
--
-- Mexer só no bloco create table funciona na sua máquina e falha silenciosamente
-- na de quem já instalou — o create table if not exists simplesmente não roda.
-- ------------------------------------------------------------
-- ============================================================

-- ============================================================
-- TABELAS
-- ============================================================

create table if not exists metodos_pagamento (
  id              uuid primary key default gen_random_uuid(),
  nome            text not null,
  tipo            text not null check (tipo in ('a_vista', 'cartao_credito')),
  dia_vencimento  integer,
  dia_fechamento  integer
);

create table if not exists categorias (
  id                    uuid primary key default gen_random_uuid(),
  nome                  text not null,
  tipo_custo            text not null check (tipo_custo in ('fixo', 'variavel')),
  limite_orcamento      numeric default 0.00,
  icone                 text default '💰',
  cor_hex               text default '#6366f1',
  prioridade            text not null default 'importante' check (prioridade in ('essencial', 'importante', 'superfluo')),
  valor_previsto        numeric default 0,
  metodo_pagamento_id   uuid references metodos_pagamento(id) on delete set null
);

create table if not exists origens_receita (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  created_at  timestamptz default now()
);

create table if not exists regras_categorizacao (
  id                            uuid primary key default gen_random_uuid(),
  termo_busca                   text not null unique,
  categoria_id_sugerida         uuid references categorias(id) on delete cascade,
  metodo_pagamento_id_sugerido  uuid references metodos_pagamento(id) on delete set null
);

create table if not exists receitas_recorrentes (
  id                    uuid primary key default gen_random_uuid(),
  descricao             text not null,
  valor                 numeric not null check (valor > 0),
  dia_previsto          integer not null check (dia_previsto >= 1 and dia_previsto <= 31),
  metodo_pagamento_id   uuid not null references metodos_pagamento(id),
  origem_receita_id     uuid references origens_receita(id),
  inicio                date not null default (date_trunc('month', now()))::date,
  -- "Sem prazo" no app grava 1200 (100 anos): os filtros já são
  -- "inicio <= mês < inicio + meses" e valem para os dois casos.
  meses                 integer not null default 12 check (meses >= 1 and meses <= 1200),
  ativo                 boolean not null default true,
  created_at            timestamptz not null default now(),
  criado_por            text not null default 'Usuário'
);

-- Instalações anteriores ao "sem prazo" têm o limite antigo de 60 meses, e o
-- create table acima não as alcança. Sem isto, salvar "sem prazo" falha com
-- violação de constraint em quem já usava o app.
alter table receitas_recorrentes drop constraint if exists receitas_recorrentes_meses_check;
alter table receitas_recorrentes add constraint receitas_recorrentes_meses_check
  check (meses >= 1 and meses <= 1200);

-- contas_agendadas e pagamentos_mensais vêm ANTES de transacoes: esta última tem
-- uma chave estrangeira para pagamentos_mensais, e o Postgres exige que a tabela
-- referenciada já exista. Não reordene sem conferir esse vínculo.
create table if not exists contas_agendadas (
  id                    uuid primary key default gen_random_uuid(),
  nome                  text not null,
  valor_previsto        numeric,
  dia_vencimento        integer not null check (dia_vencimento >= 1 and dia_vencimento <= 31),
  categoria_id          uuid references categorias(id) on delete set null,
  metodo_pagamento_id   uuid references metodos_pagamento(id) on delete set null,
  ativo                 boolean not null default true,
  created_at            timestamptz default now(),
  tipo                  text not null default 'fixo' check (tipo in ('fixo', 'variavel', 'fatura_cartao')),
  total_parcelas        integer,
  mes_inicio            integer not null default 1,
  ano_inicio            integer not null default (extract(year from (now() at time zone 'America/Sao_Paulo')))::integer
);

-- Instalações criadas antes de `ano_inicio` existir: adiciona sem perder dados.
alter table contas_agendadas
  add column if not exists ano_inicio integer not null
  default (extract(year from (now() at time zone 'America/Sao_Paulo')))::integer;

create table if not exists pagamentos_mensais (
  id          uuid primary key default gen_random_uuid(),
  conta_id    uuid not null references contas_agendadas(id) on delete cascade,
  ano         smallint not null,
  mes         smallint not null check (mes >= 1 and mes <= 12),
  pago        boolean not null default false,
  -- Soma dos lançamentos vinculados (transacoes.pagamento_mensal_id). Sem vínculo,
  -- cai no valor_previsto da conta. Gravado na confirmação, não calculado na leitura.
  valor_pago  numeric,
  pago_em     timestamptz,
  unique (conta_id, ano, mes)
);

create table if not exists transacoes (
  id                      uuid primary key default gen_random_uuid(),
  metodo_pagamento_id     uuid references metodos_pagamento(id) on delete set null,
  categoria_id            uuid references categorias(id) on delete set null,
  descricao               text not null,
  valor                   numeric not null,
  data_transacao          date not null,
  data_fatura             date,
  criado_por              text not null default 'Usuário',
  created_at              timestamptz default now(),
  hash_importacao         text,
  origem_importacao       text,
  parcela_num             integer,
  parcela_total           integer,
  grupo_parcela           text,
  -- Transação registrada = já paga. Pendência vive só na agenda (contas_agendadas +
  -- pagamentos_mensais); nenhum insert informa esta coluna, o default é a fonte do valor.
  pago                    boolean not null default true,
  pago_em                 timestamptz,
  origem_receita_id       uuid references origens_receita(id) on delete set null,
  receita_recorrente_id   uuid references receitas_recorrentes(id) on delete set null,
  -- Conta do calendário que este lançamento quitou. Sempre escolhido à mão em
  -- Contas a Pagar; vários lançamentos podem apontar para a mesma conta/mês.
  pagamento_mensal_id     uuid references pagamentos_mensais(id) on delete set null
);
create index if not exists idx_transacoes_pagamento_mensal on transacoes(pagamento_mensal_id);

create table if not exists importacoes (
  id                    uuid primary key default gen_random_uuid(),
  nome_arquivo          text,
  metodo_pagamento_id   uuid references metodos_pagamento(id) on delete set null,
  total_linhas          integer default 0,
  total_inseridas       integer default 0,
  total_ignoradas       integer default 0,
  created_at            timestamptz default now()
);

create table if not exists configuracoes (
  chave       text primary key,
  valor       text,
  updated_at  timestamptz default now()
);

create table if not exists push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  ativo       boolean not null default true,
  criado_em   timestamptz default now()
);

create table if not exists notificacoes_enviadas (
  id                uuid primary key default gen_random_uuid(),
  data_referencia   date not null,
  tipo              text not null check (tipo in ('hoje', 'amanha', 'semanal')),
  enviado_em        timestamptz default now(),
  total_contas      integer,
  unique (data_referencia, tipo)
);

create table if not exists compras_produtos (
  id                uuid primary key default gen_random_uuid(),
  nome              text not null,
  precisa_comprar   boolean not null default false,
  created_at        timestamptz default now(),
  ativo             boolean not null default true
);

create table if not exists compras (
  id          uuid primary key default gen_random_uuid(),
  data        date not null,
  origem      text not null default 'cupom' check (origem in ('cupom', 'manual')),
  total       numeric,
  chave_nfe   text unique,
  created_at  timestamptz default now()
);

create table if not exists compras_itens (
  id          uuid primary key default gen_random_uuid(),
  compra_id   uuid not null references compras(id) on delete cascade,
  produto_id  uuid references compras_produtos(id) on delete set null,
  valor       numeric not null,
  quantidade  numeric,
  nome_cupom  text,
  created_at  timestamptz default now()
);

-- Listas personalizadas de produtos (ex.: "Feira", "Farmácia"). Um produto pode
-- estar em várias — por isso a tabela de junção em vez de uma coluna no produto.
create table if not exists compras_listas (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  cor_hex     text not null default '#B5ED7A',
  created_at  timestamptz default now()
);

create table if not exists compras_lista_itens (
  lista_id    uuid not null references compras_listas(id) on delete cascade,
  produto_id  uuid not null references compras_produtos(id) on delete cascade,
  created_at  timestamptz default now(),
  primary key (lista_id, produto_id)
);

create table if not exists compras_apelidos (
  id          uuid primary key default gen_random_uuid(),
  texto_cupom text not null unique,
  produto_id  uuid not null references compras_produtos(id) on delete cascade,
  created_at  timestamptz default now()
);

create table if not exists transferencia_termos (
  id          uuid primary key default gen_random_uuid(),
  termo       text not null unique,
  created_at  timestamptz default now()
);

-- ============================================================
-- ÍNDICES
-- ============================================================

create unique index if not exists compras_produtos_nome_norm_idx on compras_produtos (lower(btrim(nome)));
create unique index if not exists compras_listas_nome_norm_idx on compras_listas (lower(btrim(nome)));
create index if not exists compras_lista_itens_produto_idx on compras_lista_itens (produto_id);
create index if not exists compras_itens_compra_idx on compras_itens (compra_id);
create index if not exists compras_itens_produto_idx on compras_itens (produto_id);
create index if not exists idx_pagamentos_mensais_mes on pagamentos_mensais (ano, mes);
create index if not exists idx_regras_termo on regras_categorizacao (termo_busca);
create index if not exists idx_transacoes_grupo_parcela on transacoes (grupo_parcela);
create unique index if not exists idx_transacoes_hash_importacao on transacoes (hash_importacao) where (hash_importacao is not null);
create index if not exists idx_transacoes_metodo on transacoes (metodo_pagamento_id);
create index if not exists idx_transacoes_categoria on transacoes (categoria_id);
create index if not exists idx_transacoes_data_fatura on transacoes (data_fatura);

-- ============================================================
-- ROW LEVEL SECURITY
--
-- O app usa Supabase Auth (email/senha): consultas do browser após login
-- rodam como role 'authenticated'. Todas as tabelas liberam acesso total
-- para qualquer sessão autenticada — é um app de uso familiar/compartilhado,
-- não há isolamento por usuário dentro do mesmo projeto Supabase. Cada
-- família deve ter seu próprio projeto Supabase (não compartilhar um banco
-- entre famílias diferentes).
--
-- Rotas server-side (cron de notificações, análise mensal via IA) usam a
-- service role key (src/lib/supabase-admin.ts), que ignora RLS.
-- ============================================================

do $$
declare t text;
begin
  foreach t in array array[
    'metodos_pagamento', 'categorias', 'origens_receita', 'regras_categorizacao',
    'receitas_recorrentes', 'transacoes', 'contas_agendadas', 'pagamentos_mensais',
    'importacoes', 'configuracoes', 'push_subscriptions', 'compras_produtos',
    'compras', 'compras_itens', 'compras_apelidos', 'transferencia_termos',
    'compras_listas', 'compras_lista_itens'
  ]
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_auth_all', t);
    execute format(
      'create policy %I on %I for all to authenticated using (true) with check (true)',
      t || '_auth_all', t
    );
  end loop;
end $$;

-- Log de notificações enviadas: só leitura para autenticados.
-- Escrita fica só com a service role (rota /api/notifications/run).
alter table notificacoes_enviadas enable row level security;
drop policy if exists auth_read on notificacoes_enviadas;
create policy auth_read on notificacoes_enviadas for select to authenticated using (true);

-- ============================================================
-- SEED mínimo (preferência de notificação; não sobrescreve se já existir)
-- ============================================================

insert into configuracoes (chave, valor) values
  ('notif_horario', '09:00')
on conflict (chave) do nothing;
