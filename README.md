# Dashboard de funil de leads para escritórios de advocacia

Painel que acompanha o caminho de um lead, do primeiro contato com uma **atendente de IA** até o **contrato assinado**. Os dados ficam no **Supabase (PostgreSQL)**.

**Demo:** https://kellyr5.github.io/dashboard-leads-advocacia/ (roda com dados fictícios, sem precisar de banco)

![Captura do dashboard](docs/captura.jpg)

## O que o painel responde

| Pergunta | Onde |
|---|---|
| Quantos leads chegaram, quantos viraram contrato e a que custo? | Indicadores do topo, com variação em relação ao período anterior |
| Em que etapa os leads se perdem? | Funil: lead → qualificado pela IA → consulta agendada → contrato |
| O volume está subindo? | Leads por dia, com média móvel de 7 dias |
| Qual canal traz cliente, e não só clique? | Conversão por origem, com custo por lead e por contrato |
| Quais áreas do direito dão mais retorno? | Contratos e honorários por área |
| Onde a atendente de IA falha? | Motivos de perda, com destaque para "Atendente não soube responder" |

Todos os gráficos podem ser filtrados por período, origem e área do direito. Cada gráfico também pode ser visto como tabela, e as tabelas servem de alternativa acessível.

## Arquitetura

```
Navegador (HTML + JS puro, gráficos em SVG)
   │  supabase.rpc('metricas_dashboard', { p_dias, p_origem, p_area })
   ▼
Supabase / PostgreSQL
   ├─ tabelas: escritorios, leads, gastos_midia   (RLS ativado)
   └─ função metricas_dashboard()  → devolve um único JSON já agregado
```

Três decisões principais:

- **A agregação acontece no banco.** O navegador recebe só os números, nunca a lista de leads. Assim trafegam menos dados e nenhum dado pessoal chega ao front, o que importa por causa da LGPD.
- **Row Level Security ligado.** Na demonstração, o papel `anon` só consegue ler. Em produção, a política filtraria pelo escritório do usuário autenticado.
- **Modo demonstração com o mesmo formato.** Sem Supabase configurado, `js/agregacao.js` aplica a mesma lógica da função SQL sobre dados gerados no navegador, com semente fixa. O restante do app não sabe de onde vêm os dados.

## Destaques do SQL

- `percentile_cont(0.5)` para a **mediana** do tempo da primeira resposta da IA. A média seria distorcida pelos poucos casos que demoram minutos.
- **Comparação com o período anterior** de mesmo tamanho, calculada na mesma consulta.
- **Rateio do investimento em mídia.** A mídia é comprada por origem e não por área, então, com o filtro de área ativo, o gasto é dividido pela fatia de leads daquela área.
- `generate_series` preenche os dias sem leads, para que o gráfico diário não tenha buracos.
- `check constraints` garantem a consistência: um contrato ganho tem valor e está na etapa 4, e um lead perdido sempre tem motivo.

## Como rodar

**Modo demonstração (sem banco):**

```bash
python -m http.server 8000
# abra http://localhost:8000
```

**Com Supabase:**

1. No SQL Editor do Supabase, rode em ordem `supabase/01_schema.sql`, `02_dados_teste.sql` e `03_funcao_dashboard.sql`.
2. Em `js/config.js`, preencha `SUPABASE_URL` e `SUPABASE_ANON_KEY` (Project Settings → API).
3. Sirva a pasta como acima. O selo no topo passa a mostrar "Dados do Supabase".

A chave `anon` é pública por natureza, e o que protege os dados é o RLS. A chave `service_role` nunca vai para o front.

## Estrutura

```
index.html
css/style.css
js/app.js           filtros, indicadores, tabelas
js/graficos.js      gráficos em SVG com tooltip (sem biblioteca)
js/agregacao.js     mesma lógica da função SQL, para o modo demonstração
js/dados-demo.js    gerador de dados fictícios com semente fixa
supabase/           schema, dados de teste e função do dashboard
```

## Próximos passos

- Login com Supabase Auth e RLS por escritório.
- Tabela `conversas` com o log da atendente, para listar as conversas em que ela "não soube responder" e corrigir o roteiro.
- Atualização em tempo real com Supabase Realtime.

---

Todos os dados são fictícios e foram gerados para demonstração. Projeto de Kelly dos Reis Leite.
