-- =============================================================
-- Dashboard de funil de leads para escritórios de advocacia
-- Schema do banco (PostgreSQL / Supabase)
-- Rode este arquivo primeiro no SQL Editor do Supabase.
-- =============================================================

-- Etapas do funil, na ordem em que o lead avança:
--   1 = lead recebido
--   2 = qualificado pela atendente de IA
--   3 = consulta agendada com o advogado
--   4 = contrato fechado
create table if not exists escritorios (
  id         bigint generated always as identity primary key,
  nome       text not null,
  cidade     text,
  criado_em  timestamptz not null default now()
);

create table if not exists leads (
  id                     bigint generated always as identity primary key,
  escritorio_id          bigint not null references escritorios(id),
  criado_em              timestamptz not null,
  origem                 text not null check (origem in
                           ('Meta Ads', 'Instagram orgânico', 'Google Ads', 'Indicação', 'Site')),
  area                   text not null check (area in
                           ('Trabalhista', 'Previdenciário', 'Família', 'Consumidor', 'Criminal')),
  etapa                  smallint not null default 1 check (etapa between 1 and 4),
  status                 text not null default 'aberto' check (status in ('aberto', 'ganho', 'perdido')),
  motivo_perda           text,
  primeira_resposta_seg  integer check (primeira_resposta_seg >= 0),
  valor_contrato         numeric(10, 2),
  -- Regras de consistência: contrato fechado = etapa 4 e ganho; perda sempre com motivo.
  constraint ganho_tem_contrato check (status <> 'ganho' or (etapa = 4 and valor_contrato is not null)),
  constraint perda_tem_motivo  check (status <> 'perdido' or motivo_perda is not null)
);

-- Investimento diário em mídia por origem (para custo por lead).
create table if not exists gastos_midia (
  id             bigint generated always as identity primary key,
  escritorio_id  bigint not null references escritorios(id),
  dia            date not null,
  origem         text not null,
  valor          numeric(10, 2) not null check (valor >= 0),
  unique (escritorio_id, dia, origem)
);

-- Índices para os filtros do dashboard (período, origem, área).
create index if not exists leads_criado_em_idx on leads (criado_em);
create index if not exists leads_origem_area_idx on leads (origem, area);
create index if not exists gastos_dia_idx on gastos_midia (dia);

-- -------------------------------------------------------------
-- Segurança (RLS)
-- O dashboard público só lê, e só os dados fictícios de demonstração.
-- Em produção, troque a política por uma que filtre pelo escritório
-- do usuário autenticado (auth.uid()).
-- -------------------------------------------------------------
alter table escritorios  enable row level security;
alter table leads        enable row level security;
alter table gastos_midia enable row level security;

drop policy if exists "leitura publica demo" on escritorios;
drop policy if exists "leitura publica demo" on leads;
drop policy if exists "leitura publica demo" on gastos_midia;

create policy "leitura publica demo" on escritorios  for select to anon using (true);
create policy "leitura publica demo" on leads        for select to anon using (true);
create policy "leitura publica demo" on gastos_midia for select to anon using (true);
