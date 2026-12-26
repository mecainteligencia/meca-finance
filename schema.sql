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
--   3. Rode o app e cadastre suas contas e cartões pela tela de
--      Configurações. As categorias já vêm com as comuns a toda casa
--      (ver SEED abaixo); edite, apague ou crie outras na mesma tela.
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
  dia_fechamento  integer,
  -- Saldo que o banco informa no OFX (LEDGERBAL), gravado na importação.
  saldo_banco     numeric,
  saldo_banco_em  date
);

-- Instalações anteriores ao saldo por conta.
alter table metodos_pagamento add column if not exists saldo_banco numeric;
alter table metodos_pagamento add column if not exists saldo_banco_em date;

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
  pagamento_mensal_id     uuid references pagamentos_mensais(id) on delete set null,
  -- Código que o banco dá a cada transação no OFX (FITID). Reconhece a mesma
  -- transação numa nova importação mesmo se o banco mudar o texto da descrição.
  fitid                   text
);
create index if not exists idx_transacoes_pagamento_mensal on transacoes(pagamento_mensal_id);
-- Instalações anteriores ao FITID.
alter table transacoes add column if not exists fitid text;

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

-- Objetivos de economia (tela Objetivos). O valor guardado vem dos aportes
-- registrados à mão ou, com metodo_pagamento_id, do saldo daquela conta (OFX).
create table if not exists objetivos (
  id                    uuid primary key default gen_random_uuid(),
  nome                  text not null,
  valor_alvo            numeric not null check (valor_alvo > 0),
  prazo                 date,
  metodo_pagamento_id   uuid references metodos_pagamento(id) on delete set null,
  created_at            timestamptz default now()
);

-- Valor guardado (positivo) ou retirado (negativo) de um objetivo.
create table if not exists objetivos_aportes (
  id            uuid primary key default gen_random_uuid(),
  objetivo_id   uuid not null references objetivos(id) on delete cascade,
  valor         numeric not null check (valor <> 0),
  data          date not null default (now() at time zone 'America/Sao_Paulo')::date,
  created_at    timestamptz default now()
);
create index if not exists idx_objetivos_aportes_objetivo on objetivos_aportes (objetivo_id);

-- Conexões Open Finance (Pluggy / Meu Pluggy gratuito para uso pessoal).
-- Contas pessoais na Pluggy não têm endpoint de listagem de items, então cada
-- itemId copiado do Meu Pluggy fica registrado aqui com o status do último sync.
create table if not exists pluggy_itens (
  id                    uuid primary key default gen_random_uuid(),
  pluggy_item_id        text not null unique,
  apelido               text not null,
  perfil                text not null default 'principal' check (perfil in ('principal', 'secundario')),
  status                text,
  ultimo_erro           text,
  ultima_sincronizacao  timestamptz,
  consentimento_expira_em timestamptz,  -- autorização do Meu Pluggy dura 1 ano
  ativo                 boolean not null default true,
  created_at            timestamptz not null default now()
);

-- Mapeia cada conta/cartão exposto por um itemId da Pluggy para um método do app.
-- metodo_pagamento_id nulo significa conta ignorada na sincronização.
create table if not exists pluggy_contas (
  id                    uuid primary key default gen_random_uuid(),
  item_id               uuid not null references pluggy_itens(id) on delete cascade,
  pluggy_account_id     text not null unique,
  pluggy_type           text not null check (pluggy_type in ('BANK', 'CREDIT')),
  pluggy_nome           text not null,
  metodo_pagamento_id   uuid references metodos_pagamento(id) on delete set null,
  criado_por            text not null default 'Usuário',
  sincronizar_desde     date not null default (now() at time zone 'America/Sao_Paulo')::date,
  cursor_data           date,
  faturas               jsonb not null default '{}'::jsonb,  -- cache billId → vencimento (o Open Finance limita a 30 consultas/mês)
  ativo                 boolean not null default true,
  created_at            timestamptz not null default now()
);
create index if not exists idx_pluggy_contas_item on pluggy_contas (item_id);
create index if not exists idx_pluggy_contas_metodo on pluggy_contas (metodo_pagamento_id);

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
-- Restrito a 'pluggy:%' para nunca falhar em bancos que já tinham OFX antigos
-- com FITIDs repetidos (alguns bancos emitem FITID = 0 no OFX).
create unique index if not exists idx_transacoes_metodo_fitid on transacoes (metodo_pagamento_id, fitid) where (fitid like 'pluggy:%');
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
-- Rotas server-side (cron de notificações, chat com IA) usam a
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
    'compras_listas', 'compras_lista_itens', 'objetivos', 'objetivos_aportes',
    'pluggy_itens', 'pluggy_contas'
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

-- Segredos nunca ficam acessíveis pela API pública do Supabase (role
-- authenticated): só rotas server-side com service_role leem ou gravam. Pluggy
-- (client_secret, webhook_secret), chave da IA, chave privada de push e segredo do
-- cron. Um script injetado na página não leva nenhum deles.
drop policy if exists configuracoes_pluggy_segredos on configuracoes;
drop policy if exists configuracoes_segredos on configuracoes;
create policy configuracoes_segredos on configuracoes as restrictive for all to authenticated
  using (chave not like 'pluggy_%secret%' and chave not in ('ai_api_key', 'vapid_private_key', 'cron_secret'))
  with check (chave not like 'pluggy_%secret%' and chave not in ('ai_api_key', 'vapid_private_key', 'cron_secret'));

-- Verificação em duas etapas (Configurações > Segurança). Política RESTRICTIVE
-- soma-se às de cima: quem ativou o app autenticador e entrou só com a senha
-- (sessão aal1) não lê nem grava nada. Quem não ativou continua como antes.
-- A função fica num schema que a API não expõe e lê auth.mfa_factors por
-- dentro (security definer): a tabela guarda o segredo do autenticador.
create schema if not exists privado;
grant usage on schema privado to authenticated;

create or replace function privado.duas_etapas_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors
        where user_id = auth.uid() and status = 'verified'
      );
$$;
revoke all on function privado.duas_etapas_ok() from public;
grant execute on function privado.duas_etapas_ok() to authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'metodos_pagamento', 'categorias', 'origens_receita', 'regras_categorizacao',
    'receitas_recorrentes', 'transacoes', 'contas_agendadas', 'pagamentos_mensais',
    'importacoes', 'configuracoes', 'push_subscriptions', 'compras_produtos',
    'compras', 'compras_itens', 'compras_apelidos', 'transferencia_termos',
    'compras_listas', 'compras_lista_itens', 'notificacoes_enviadas',
    'objetivos', 'objetivos_aportes', 'pluggy_itens', 'pluggy_contas'
  ]
  loop
    execute format('drop policy if exists %I on %I', t || '_duas_etapas', t);
    -- (select ...) avalia a função uma vez por consulta, não uma vez por linha.
    execute format(
      'create policy %I on %I as restrictive for all to authenticated '
      'using ((select privado.duas_etapas_ok())) with check ((select privado.duas_etapas_ok()))',
      t || '_duas_etapas', t
    );
  end loop;
end $$;

-- ============================================================
-- CONECTOR (Claude, ChatGPT...): só o que as ferramentas dele usam.
--
-- O acesso que a IA recebe pelo login do conector vale como o seu e, usado direto
-- na API do Supabase, leria as chaves guardadas em configuracoes e apagaria qualquer
-- coisa. Ele se distingue pela marca client_id no token. Estas regras RESTRICTIVE o
-- limitam a: ler cadastros, lançamentos, receitas recorrentes e contas a pagar; ler da configuração só os
-- membros; lançar transações marcadas como do conector; e desfazer as que ele mesmo
-- lançou nas últimas 24 horas. O app não tem client_id e não é afetado.
-- ============================================================

create or replace function privado.eh_conector() returns boolean
language sql stable set search_path = '' as $$
  select (auth.jwt() ->> 'client_id') is not null;
$$;
revoke all on function privado.eh_conector() from public;
grant execute on function privado.eh_conector() to authenticated;

do $$
declare
  t text;
  fora text := 'not (select privado.eh_conector())';
  -- Tabelas que as ferramentas leem por inteiro.
  leitura text[] := array['metodos_pagamento', 'categorias', 'origens_receita', 'transacoes',
                          'contas_agendadas', 'pagamentos_mensais',
                          -- Previsão dos próximos meses, igual à aba Projeção.
                          'receitas_recorrentes', 'transferencia_termos'];
begin
  foreach t in array array[
    'metodos_pagamento', 'categorias', 'origens_receita', 'regras_categorizacao',
    'receitas_recorrentes', 'transacoes', 'contas_agendadas', 'pagamentos_mensais',
    'importacoes', 'configuracoes', 'push_subscriptions', 'compras_produtos',
    'compras', 'compras_itens', 'compras_apelidos', 'transferencia_termos',
    'compras_listas', 'compras_lista_itens', 'notificacoes_enviadas',
    'objetivos', 'objetivos_aportes', 'pluggy_itens', 'pluggy_contas'
  ]
  loop
    execute format('drop policy if exists %I on %I', t || '_conector_ler', t);
    if not t = any(leitura) then
      execute format('create policy %I on %I as restrictive for select to authenticated using (%s)',
        t || '_conector_ler', t,
        case when t = 'configuracoes' then fora || ' or chave = ''membros''' else fora end);
    end if;

    execute format('drop policy if exists %I on %I', t || '_conector_gravar', t);
    execute format('create policy %I on %I as restrictive for insert to authenticated with check (%s)',
      t || '_conector_gravar', t,
      case when t = 'transacoes' then fora || ' or origem_importacao = ''conector''' else fora end);

    execute format('drop policy if exists %I on %I', t || '_conector_alterar', t);
    execute format('create policy %I on %I as restrictive for update to authenticated using (%s)',
      t || '_conector_alterar', t, fora);

    execute format('drop policy if exists %I on %I', t || '_conector_apagar', t);
    execute format('create policy %I on %I as restrictive for delete to authenticated using (%s)',
      t || '_conector_apagar', t,
      case when t = 'transacoes'
        then fora || ' or (origem_importacao = ''conector'' and created_at > now() - interval ''1 day'')'
        else fora end);
  end loop;
end $$;

-- ============================================================
-- INTEGRIDADE: regras que o banco garante sozinho, venha a gravação do app,
-- da Pluggy, do conector ou de um SQL à mão.
-- ============================================================

-- valor_pago de uma conta marcada como paga = soma dos lançamentos vinculados;
-- sem vínculo, o previsto da conta. Antes só o calendário recalculava, então
-- excluir ou mudar um lançamento por outro caminho deixava o total errado.
-- Conta desmarcada (pago = false) não é tocada: a marcação continua manual.
-- security definer: as regras do conector o proíbem de alterar pagamentos_mensais,
-- e sem isso o "desfazer último lançamento" dele falharia.
create or replace function privado.recalcular_valor_pago(p uuid) returns void
language sql security definer set search_path = '' as $$
  update public.pagamentos_mensais pm set valor_pago = coalesce(
      (select sum(abs(t.valor)) from public.transacoes t where t.pagamento_mensal_id = p),
      (select ca.valor_previsto from public.contas_agendadas ca where ca.id = pm.conta_id))
  where pm.id = p and pm.pago;
$$;
revoke all on function privado.recalcular_valor_pago(uuid) from public;

create or replace function privado.transacoes_valor_pago() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and old.pagamento_mensal_id is not null then
    perform privado.recalcular_valor_pago(old.pagamento_mensal_id);
  end if;
  if tg_op <> 'DELETE' and new.pagamento_mensal_id is not null
     and (tg_op = 'INSERT' or new.pagamento_mensal_id is distinct from old.pagamento_mensal_id) then
    perform privado.recalcular_valor_pago(new.pagamento_mensal_id);
  end if;
  return null;
end $$;
revoke all on function privado.transacoes_valor_pago() from public;

drop trigger if exists transacoes_valor_pago on transacoes;
create trigger transacoes_valor_pago after insert or delete or update of pagamento_mensal_id, valor
  on transacoes for each row execute function privado.transacoes_valor_pago();

-- Saída com a categoria de uma conta a pagar marca a conta do mês como paga e se
-- vincula a ela. Só quando a categoria é de uma conta só (duas contas na mesma
-- categoria ficam no manual) e o valor fica a até 20% do previsto (um Pix de R$ 10
-- na categoria do aluguel não quita o aluguel). Conta já marcada não é tocada.
-- Fatura de cartão fica de fora: quem a marca é o pagamento vindo do Open Finance.
create or replace function privado.transacoes_conta_paga() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c   public.contas_agendadas;
  a   int := extract(year from new.data_transacao);
  m   int := extract(month from new.data_transacao);
  pg  uuid;
begin
  if new.valor >= 0 or new.categoria_id is null or new.pagamento_mensal_id is not null
     or (tg_op = 'UPDATE' and new.categoria_id is not distinct from old.categoria_id) then
    return new;
  end if;
  select * into c from public.contas_agendadas
   where ativo and tipo <> 'fatura_cartao' and categoria_id = new.categoria_id;
  if (select count(*) from public.contas_agendadas
       where ativo and tipo <> 'fatura_cartao' and categoria_id = new.categoria_id) <> 1
     or c.valor_previsto is null
     or abs(new.valor) not between c.valor_previsto * 0.8 and c.valor_previsto * 1.2
     or a * 12 + m < c.ano_inicio * 12 + c.mes_inicio
     or (c.total_parcelas is not null and a * 12 + m >= c.ano_inicio * 12 + c.mes_inicio + c.total_parcelas) then
    return new;
  end if;
  insert into public.pagamentos_mensais (conta_id, ano, mes, pago, valor_pago, pago_em)
  values (c.id, a, m, true, abs(new.valor), new.data_transacao::timestamptz)
  on conflict (conta_id, ano, mes) do update
    set pago = true, valor_pago = excluded.valor_pago, pago_em = excluded.pago_em
    where not public.pagamentos_mensais.pago
  returning id into pg;
  new.pagamento_mensal_id := pg;
  return new;
end $$;
revoke all on function privado.transacoes_conta_paga() from public;

drop trigger if exists transacoes_conta_paga on transacoes;
create trigger transacoes_conta_paga before insert or update of categoria_id
  on transacoes for each row execute function privado.transacoes_conta_paga();

alter table metodos_pagamento drop constraint if exists metodos_pagamento_dias_check;
alter table metodos_pagamento add constraint metodos_pagamento_dias_check
  check (dia_fechamento between 1 and 31 and dia_vencimento between 1 and 31);
alter table transacoes drop constraint if exists transacoes_parcela_check;
alter table transacoes add constraint transacoes_parcela_check
  check (parcela_total is null or (parcela_total >= 2 and parcela_num between 1 and parcela_total));

-- ============================================================
-- SEED mínimo (preferência de notificação; não sobrescreve se já existir)
-- ============================================================

insert into configuracoes (chave, valor) values
  ('notif_horario', '09:00')
on conflict (chave) do nothing;

-- Data da instalação: o app insiste em ativar os lembretes só na primeira semana.
insert into configuracoes (chave, valor) values
  -- ISO com Z: o Date.parse do Safari não lê o formato padrão do Postgres.
  ('instalado_em', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
on conflict (chave) do nothing;

-- Segredo que o agendamento abaixo envia para a rota de lembretes.
-- Só cria se faltar: Configurações > Notificações também pode gerá-lo.
insert into configuracoes (chave, valor) values
  ('cron_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (chave) do nothing;

-- Categorias comuns a toda casa, para o primeiro extrato já ter onde cair.
-- Uma vez só (a marca categorias_iniciais): este arquivo roda a cada deploy, e uma
-- categoria apagada não pode voltar. Banco que já tem categorias só ganha a marca.
do $$
begin
  if not exists (select 1 from configuracoes where chave = 'categorias_iniciais') then
    if not exists (select 1 from categorias) then
      insert into categorias (nome, tipo_custo, prioridade, icone) values
        ('Aluguel',                 'fixo',     'essencial',  '🏠'),
        ('Condomínio',              'fixo',     'essencial',  '🏢'),
        ('Energia',                 'fixo',     'essencial',  '💡'),
        ('Água',                    'fixo',     'essencial',  '💧'),
        ('Internet',                'fixo',     'essencial',  '📶'),
        ('Mercado',                 'variavel', 'essencial',  '🛒'),
        ('Transporte',              'variavel', 'essencial',  '🚗'),
        ('Saúde',                   'variavel', 'essencial',  '💊'),
        ('Educação',                'fixo',     'importante', '📚'),
        ('Vestuário',               'variavel', 'importante', '👕'),
        ('Cuidados pessoais',       'variavel', 'importante', '💅'),
        ('Assinaturas',             'fixo',     'superfluo',  '📱'),
        ('Restaurantes e delivery', 'variavel', 'superfluo',  '🍽️'),
        ('Lazer',                   'variavel', 'superfluo',  '🎬'),
        ('Outros',                  'variavel', 'importante', '📦');
    end if;
    insert into configuracoes (chave, valor) values ('categorias_iniciais', 'sim');
  end if;
end $$;

-- ============================================================
-- AGENDAMENTO DOS LEMBRETES
--
-- Duas vezes por dia (9h e 21h de Brasília) o Supabase chama /api/notifications/run,
-- que envia na primeira das duas depois do horário escolhido no app, no máximo uma
-- vez por dia de cada tipo. Duas chamadas por dia poupam o limite gratuito da
-- hospedagem e ainda contam como uso: o Supabase pausa projetos parados.
--
-- O endereço do app não fica aqui: o próprio app grava o seu (chave app_url)
-- na primeira vez que alguém abre. Até lá, o agendamento não chama nada.
-- Rodar de novo só substitui o agendamento de mesmo nome.
-- ============================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'notif-payments-tick',
  '0 0,12 * * *',  -- 21h e 9h BRT, logo depois do sync do Open Finance
  $cron$
  select net.http_post(
    url     := (select valor from configuracoes where chave = 'app_url') || '/api/notifications/run',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select valor from configuracoes where chave = 'cron_secret')
    ),
    body    := '{}'::jsonb
  )
  where exists (select 1 from configuracoes where chave = 'app_url' and valor like 'https://%');
  $cron$
);

select cron.schedule(
  'pluggy-sync-daily',
  '0 11,23 * * *',  -- 08h e 20h BRT: o Meu Pluggy atualiza 1x/24h em horário que não controlamos
  $cron$
  select net.http_post(
    url     := (select valor from configuracoes where chave = 'app_url') || '/api/pluggy/sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select valor from configuracoes where chave = 'cron_secret')
    ),
    body    := '{}'::jsonb
  )
  where exists (select 1 from configuracoes where chave = 'app_url' and valor like 'https://%')
    and exists (select 1 from configuracoes where chave = 'pluggy_sync_auto' and valor = 'true');
  $cron$
);

-- v11: o mês de início passou a valer também para contas que repetem todo mês.
-- Uma vez só: conta repetida com pagamento marcado antes do início recua o início
-- até esse pagamento, para o histórico não sumir da tela.
do $$ begin
  if coalesce((select valor from configuracoes where chave = 'schema_versao'), '0')::int < 11 then
    update contas_agendadas c set ano_inicio = p.ini / 12, mes_inicio = p.ini % 12 + 1
      from (select conta_id, min(ano * 12 + mes - 1) as ini from pagamentos_mensais
             where pago group by conta_id) p
     where p.conta_id = c.id and c.total_parcelas is null
       and p.ini < c.ano_inicio * 12 + c.mes_inicio - 1;
  end if;
end $$;

-- v12: uma vez só, fatura de cartão que ainda tem o início automático antigo
-- (janeiro do ano do cadastro) e nenhum mês pago avança o início até o primeiro
-- vencimento depois do cadastro: deixa de nascer "em atraso". Início escolhido à
-- mão no formulário não é tocado.
do $$ begin
  if coalesce((select valor from configuracoes where chave = 'schema_versao'), '0')::int < 12 then
    update contas_agendadas c set ano_inicio = x.ini / 12, mes_inicio = x.ini % 12 + 1
      from (select id, (extract(year from d) * 12 + extract(month from d) - 1
                        + (dia_vencimento < extract(day from d))::int)::int as ini
              from (select id, dia_vencimento,
                           (created_at at time zone 'America/Sao_Paulo')::date as d
                      from contas_agendadas) s) x
     where x.id = c.id and c.total_parcelas is null and c.tipo = 'fatura_cartao'
       and c.mes_inicio = 1 and c.ano_inicio = extract(year from c.created_at at time zone 'America/Sao_Paulo')
       -- sem dia de fechamento a compra cai no mês dela: adiantar o início a tiraria do Livre
       and exists (select 1 from metodos_pagamento m where m.id = c.metodo_pagamento_id and m.dia_fechamento is not null)
       and x.ini > c.ano_inicio * 12 + c.mes_inicio - 1
       and not exists (select 1 from pagamentos_mensais p where p.conta_id = c.id and p.pago);
  end if;
end $$;

-- ============================================================
-- CADASTRO FECHADO DENTRO DO BANCO
-- Projeto novo do Supabase aceita cadastro direto pela API com a chave pública
-- (que vai no JavaScript do site): qualquer pessoa criaria uma conta e veria
-- todos os dados. Aqui só passa conta criada pelo próprio app (Configuração
-- inicial ou Configurações > Segurança), que leva app_metadata.criado_pelo_app.
-- O cadastro pela API não consegue gravar app_metadata.
--
-- A conferência é no fim da transação (constraint trigger adiada): o Supabase
-- insere a conta e só depois grava o app_metadata, na mesma transação. Sem a
-- marca, a conta é desfeita. Consequência: "Add user" no painel do Supabase
-- também é recusado; logins novos se criam pelo app.
-- ============================================================

create or replace function privado.so_contas_do_app() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from auth.users
    where id = new.id and raw_app_meta_data ->> 'criado_pelo_app' = 'true'
  ) then
    raise exception 'Cadastro fechado: os logins deste app só são criados pelo próprio app.';
  end if;
  return null;
end $$;

-- Criada só se ainda não existe: recriar exigiria ser dono de auth.users, o que o
-- Supabase não dá. Mudança de regra vai na função acima, que é substituída sempre.
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'so_contas_do_app' and tgrelid = 'auth.users'::regclass) then
    create constraint trigger so_contas_do_app
      after insert on auth.users
      deferrable initially deferred
      for each row execute function privado.so_contas_do_app();
  end if;
end $$;

-- Senha esquecida sem e-mail: quem apaga o último login no painel do Supabase
-- (só o dono entra lá) reabre a Configuração inicial por 1 hora. Nenhuma tabela
-- do app aponta para auth.users, então apagar um login não apaga dado nenhum.
create or replace function privado.reabre_instalacao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.users) then
    insert into public.configuracoes (chave, valor) values ('instalacao_aberta_em', now()::text)
    on conflict (chave) do update set valor = excluded.valor, updated_at = now();
  end if;
  return null;
end $$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'reabre_instalacao' and tgrelid = 'auth.users'::regclass) then
    create trigger reabre_instalacao
      after delete on auth.users
      for each statement execute function privado.reabre_instalacao();
  end if;
end $$;

-- Prazo da Configuração inicial: enquanto não existe nenhum login, cada
-- publicação reabre por 1 hora a criação do primeiro (api/instalacao).
insert into configuracoes (chave, valor)
select 'instalacao_aberta_em', now()::text
where not exists (select 1 from auth.users)
on conflict (chave) do update set valor = excluded.valor, updated_at = now();

-- ============================================================
-- VERSÃO DO BANCO — sempre a última instrução do arquivo.
-- Suba o número junto com SCHEMA_VERSAO em src/lib/versao.ts sempre que o
-- código passar a depender de algo novo aqui. Abaixo do esperado, o app
-- mostra o aviso "rode o schema.sql".
-- ============================================================

insert into configuracoes (chave, valor) values ('schema_versao', '13')
on conflict (chave) do update set valor = excluded.valor, updated_at = now();
