-- =============================================================
-- Dados de teste (fictícios) — 120 dias de leads
-- Nenhum dado real de cliente: nomes, valores e conversas são gerados.
-- Rode depois de 01_schema.sql. Pode rodar de novo: ele limpa antes.
-- =============================================================

truncate leads, gastos_midia, escritorios restart identity;

insert into escritorios (nome, cidade) values ('Escritório Demonstração', 'Itajubá - MG');

select setseed(0.42);  -- mesma semente = mesmos dados a cada execução

with dias as (
  select (current_date - g)::date as dia, g as dias_atras
  from generate_series(0, 119) as g
),
-- Quantos leads por dia: tendência de alta, menos movimento no fim de semana.
volume as (
  select dia,
         greatest(2, round(
           (9 + 6 * (119 - dias_atras) / 119.0)
           * case extract(isodow from dia) when 6 then 0.6 when 7 then 0.45 else 1 end
           + random() * 5 - 2
         ))::int as n
  from dias
),
base as (
  select v.dia,
         v.dia + make_interval(mins => floor(random() * 840)::int + 480) as criado_em,
         random() as r_origem, random() as r_area,
         random() as r_q, random() as r_c, random() as r_k,
         random() as r_motivo, random() as r_resp, random() as r_valor
  from volume v, generate_series(1, v.n)
),
classificado as (
  select *,
    case when r_origem < 0.40 then 'Meta Ads'
         when r_origem < 0.65 then 'Instagram orgânico'
         when r_origem < 0.85 then 'Google Ads'
         when r_origem < 0.95 then 'Indicação'
         else 'Site' end as origem,
    case when r_area < 0.30 then 'Trabalhista'
         when r_area < 0.55 then 'Previdenciário'
         when r_area < 0.75 then 'Família'
         when r_area < 0.90 then 'Consumidor'
         else 'Criminal' end as area
  from base
),
avanco as (
  -- Probabilidade de passar de cada etapa depende da origem.
  select *,
    -- Calibrado para ~8% de conversão lead → contrato (faixa de mercado: 5–15%).
    case origem when 'Indicação' then 0.70 when 'Google Ads' then 0.50 when 'Site' then 0.45
                when 'Meta Ads' then 0.35 else 0.30 end as p_qualifica,
    case origem when 'Indicação' then 0.65 else 0.50 end as p_agenda,
    case origem when 'Indicação' then 0.55 else 0.35 end as p_fecha
  from classificado
),
etapas as (
  select *,
    case when r_q >= p_qualifica then 1
         when r_c >= p_agenda    then 2
         when r_k >= p_fecha     then 3
         else 4 end as etapa,
    (current_date - dia) <= 6 as recente
  from avanco
)
insert into leads (escritorio_id, criado_em, origem, area, etapa, status,
                   motivo_perda, primeira_resposta_seg, valor_contrato)
select 1, criado_em, origem, area, etapa,
  case when etapa = 4 then 'ganho'
       when recente and r_motivo < 0.6 then 'aberto'
       else 'perdido' end,
  case when etapa = 4 or (recente and r_motivo < 0.6) then null
       when etapa = 1 then
         case when r_motivo < 0.42 then 'Parou de responder'
              when r_motivo < 0.66 then 'Fora da área atendida'
              when r_motivo < 0.86 then 'Só queria informação'
              else 'Atendente não soube responder' end
       else
         case when r_motivo < 0.35 then 'Achou caro'
              when r_motivo < 0.62 then 'Fechou com outro escritório'
              when r_motivo < 0.85 then 'Parou de responder'
              else 'Transferido para humano sem retorno' end
  end,
  -- Primeira resposta da atendente de IA: quase sempre segundos, às vezes minutos.
  case when r_resp < 0.92 then 4 + floor(r_resp * 40)::int
       else 60 + floor(random() * 600)::int end,
  case when etapa = 4 then round((
    case area when 'Trabalhista' then 2500 when 'Previdenciário' then 1800
              when 'Família' then 3500 when 'Consumidor' then 1500 else 6000 end
    * (0.7 + r_valor * 0.6))::numeric, -1)
  end
from etapas;

-- Investimento diário em mídia paga (Indicação e Site não têm custo).
-- Valores levam o custo por lead às faixas de mercado: Meta R$ 30–120, Google R$ 80–250.
insert into gastos_midia (escritorio_id, dia, origem, valor)
select 1, d.dia, o.origem, round((o.base * (0.85 + random() * 0.3))::numeric, 2)
from (select (current_date - g)::date as dia from generate_series(0, 119) g) d
cross join (values ('Meta Ads', 220), ('Google Ads', 230), ('Instagram orgânico', 35)) as o(origem, base);
