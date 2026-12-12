-- =============================================================
-- Função que o dashboard chama: supabase.rpc('metricas_dashboard', {...})
-- Faz toda a agregação no banco e devolve um único JSON, então o
-- navegador nunca baixa a lista de leads (menos dados trafegando,
-- e nada de dado pessoal no front — importante pela LGPD).
-- =============================================================

create or replace function metricas_dashboard(
  p_dias   int  default 30,
  p_origem text default null,   -- null = todas as origens
  p_area   text default null,   -- null = todas as áreas
  p_fim    date default current_date
)
returns jsonb
language sql
stable
security invoker
as $$
with
params as (
  select p_fim - (p_dias - 1) as ini, p_fim as fim,
         p_fim - (2 * p_dias - 1) as ini_ant, p_fim - p_dias as fim_ant
),
-- Leads do período atual e do anterior (mesmo tamanho), já filtrados.
filtrados as (
  select l.*, l.criado_em::date as dia,
         (l.criado_em::date between p.ini and p.fim) as atual
  from leads l, params p
  where l.criado_em::date between p.ini_ant and p.fim
    and (p_origem is null or l.origem = p_origem)
    and (p_area   is null or l.area   = p_area)
),
-- Gasto por origem no período. Com filtro de área, o gasto da origem é
-- rateado pela fatia de leads daquela área (a mídia não é comprada por área).
leads_origem_total as (
  select l.origem, (l.criado_em::date between p.ini and p.fim) as atual, count(*) as n
  from leads l, params p
  where l.criado_em::date between p.ini_ant and p.fim
  group by 1, 2
),
gasto_origem as (
  select g.origem, (g.dia between p.ini and p.fim) as atual, sum(g.valor) as valor
  from gastos_midia g, params p
  where g.dia between p.ini_ant and p.fim
    and (p_origem is null or g.origem = p_origem)
  group by 1, 2
),
gasto_rateado as (
  select g.origem, g.atual,
         g.valor * coalesce(
           (select count(*)::numeric from filtrados f where f.origem = g.origem and f.atual = g.atual)
           / nullif(t.n, 0), 0) as valor
  from gasto_origem g
  left join leads_origem_total t on t.origem = g.origem and t.atual = g.atual
),
kpis as (
  select atual,
         count(*)                                         as leads,
         count(*) filter (where status = 'ganho')         as contratos,
         coalesce(sum(valor_contrato), 0)                 as receita,
         percentile_cont(0.5) within group (order by primeira_resposta_seg) as resposta_mediana_seg
  from filtrados group by atual
),
kpis_completo as (
  select k.atual, k.leads, k.contratos, k.receita, k.resposta_mediana_seg,
         round(k.contratos::numeric / nullif(k.leads, 0), 4) as conversao,
         round(coalesce(sum(g.valor), 0), 2) as gasto,
         -- Sem investimento (ex.: só Indicação) não existe custo por lead: fica nulo.
         round(nullif(sum(g.valor), 0) / nullif(k.leads, 0), 2) as cpl
  from kpis k left join gasto_rateado g on g.atual = k.atual
  group by k.atual, k.leads, k.contratos, k.receita, k.resposta_mediana_seg
),
funil as (
  select e.etapa, e.nome, count(f.id) as total
  from (values (1, 'Lead recebido'), (2, 'Qualificado pela IA'),
               (3, 'Consulta agendada'), (4, 'Contrato fechado')) as e(etapa, nome)
  left join filtrados f on f.atual and f.etapa >= e.etapa
  group by e.etapa, e.nome
),
diario as (
  select d::date as dia,
         count(f.id) as leads,
         count(f.id) filter (where f.status = 'ganho') as contratos
  from params p
  cross join generate_series(p.ini, p.fim, interval '1 day') d
  left join filtrados f on f.dia = d::date
  group by d
),
origens as (
  select f.origem, count(*) as leads,
         count(*) filter (where f.status = 'ganho') as contratos,
         coalesce(max(g.valor), 0) as gasto
  from filtrados f
  left join gasto_rateado g on g.origem = f.origem and g.atual
  where f.atual
  group by f.origem
),
areas as (
  select area, count(*) as leads,
         count(*) filter (where status = 'ganho') as contratos,
         coalesce(sum(valor_contrato), 0) as receita
  from filtrados where atual group by area
),
motivos as (
  select motivo_perda as motivo, count(*) as total
  from filtrados where atual and status = 'perdido' group by motivo_perda
)
select jsonb_build_object(
  'periodo', (select jsonb_build_object('inicio', ini, 'fim', fim) from params),
  'kpis', coalesce((select to_jsonb(k) - 'atual' from kpis_completo k where k.atual), '{}'::jsonb)
          || jsonb_build_object('anterior',
               coalesce((select to_jsonb(k) - 'atual' from kpis_completo k where not k.atual), '{}'::jsonb)),
  'funil',   (select jsonb_agg(to_jsonb(f) order by f.etapa) from funil f),
  'diario',  (select jsonb_agg(to_jsonb(d) order by d.dia) from diario d),
  'origens', coalesce((select jsonb_agg(jsonb_build_object(
                 'origem', origem, 'leads', leads, 'contratos', contratos, 'gasto', round(gasto, 2),
                 'conversao', round(contratos::numeric / nullif(leads, 0), 4),
                 'cpl', round(nullif(gasto, 0) / nullif(leads, 0), 2),
                 'custo_contrato', round(gasto / nullif(contratos, 0), 2)
               ) order by leads desc) from origens), '[]'::jsonb),
  'areas',   coalesce((select jsonb_agg(to_jsonb(a) order by a.contratos desc) from areas a), '[]'::jsonb),
  'motivos', coalesce((select jsonb_agg(to_jsonb(m) order by m.total desc) from motivos m), '[]'::jsonb)
);
$$;

grant execute on function metricas_dashboard(int, text, text, date) to anon;
