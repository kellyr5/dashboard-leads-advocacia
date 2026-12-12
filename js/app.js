import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { ORIGENS, AREAS } from './constantes.js';
import { gerarDadosDemo, isoDia } from './dados-demo.js';
import { agregar } from './agregacao.js';
import { colunasComMedia, barrasH } from './graficos.js';
import { fmt } from './formato.js';

const $ = (sel, raiz = document) => raiz.querySelector(sel);
const usarSupabase = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

// ---------- Fonte de dados ----------
let supabase = null;
let dadosDemo = null;

async function buscarMetricas(filtros) {
  if (usarSupabase) {
    if (!supabase) {
      const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
      supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    }
    // Busca 6 dias a mais só para a média móvel do gráfico diário.
    const [{ data, error }, extra] = await Promise.all([
      supabase.rpc('metricas_dashboard', { p_dias: filtros.dias, p_origem: filtros.origem, p_area: filtros.area }),
      supabase.rpc('metricas_dashboard', { p_dias: filtros.dias + 6, p_origem: filtros.origem, p_area: filtros.area }),
    ]);
    if (error || extra.error) throw error || extra.error;
    return { ...data, diarioEstendido: extra.data.diario };
  }
  dadosDemo ||= gerarDadosDemo();
  const fim = isoDia(new Date());
  const m = agregar(dadosDemo, { ...filtros, fim });
  const ext = agregar(dadosDemo, { ...filtros, dias: filtros.dias + 6, fim });
  return { ...m, diarioEstendido: ext.diario };
}

// ---------- Indicadores ----------
// melhorSobe: true quando subir é bom (leads), false quando cair é bom (custo, tempo).
const INDICADORES = [
  { chave: 'leads', rotulo: 'Leads recebidos', valor: fmt.compacto, melhorSobe: true },
  { chave: 'contratos', rotulo: 'Contratos fechados', valor: fmt.n, melhorSobe: true },
  { chave: 'conversao', rotulo: 'Taxa de conversão', valor: fmt.pct, melhorSobe: true, pontos: true },
  { chave: 'cpl', rotulo: 'Custo por lead', valor: fmt.brl2, melhorSobe: false },
  { chave: 'receita', rotulo: 'Honorários contratados', valor: fmt.brlCompacto, melhorSobe: true },
  { chave: 'resposta_mediana_seg', rotulo: 'Primeira resposta da IA', valor: fmt.seg, melhorSobe: false, nota: 'mediana' },
];

function variacao(ind, atual, anterior) {
  if (atual == null || anterior == null || (!ind.pontos && anterior === 0)) return null;
  const bruto = ind.pontos ? (atual - anterior) * 100 : (atual - anterior) / anterior;
  if (Math.abs(bruto) < (ind.pontos ? 0.05 : 0.0005)) return { texto: 'estável', classe: 'neutro', icone: '–' };
  const sobe = bruto > 0;
  const bom = sobe === ind.melhorSobe;
  const num = ind.pontos
    ? `${Math.abs(bruto).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} p.p.`
    : fmt.pct(Math.abs(bruto));
  return { texto: num, classe: bom ? 'bom' : 'ruim', icone: sobe ? '▲' : '▼', rotulo: `${sobe ? 'subiu' : 'caiu'} ${num}` };
}

// Com poucos leads no período anterior, a variação percentual engana (ex.: 1 → 8 = +700%).
const MINIMO_PARA_COMPARAR = 20;

function renderKpis(kpis, dias) {
  const comparavel = (kpis.anterior?.leads ?? 0) >= MINIMO_PARA_COMPARAR;
  $('#kpis').innerHTML = INDICADORES.map((ind) => {
    const v = comparavel ? variacao(ind, kpis[ind.chave], kpis.anterior?.[ind.chave]) : null;
    return `<div class="kpi">
      <div class="kpi__rotulo">${ind.rotulo}${ind.nota ? ` <span class="kpi__nota">(${ind.nota})</span>` : ''}</div>
      <div class="kpi__valor">${ind.valor(kpis[ind.chave])}</div>
      ${v ? `<div class="kpi__delta ${v.classe}" aria-label="${v.rotulo ?? v.texto} em relação aos ${dias} dias anteriores">
        <span aria-hidden="true">${v.icone}</span> ${v.texto}</div>` : ''}
    </div>`;
  }).join('');
  $('#kpis-ref').textContent = comparavel
    ? `Variações comparam com os ${dias} dias anteriores. Verde indica melhora; vermelho, piora.`
    : `Sem comparação: menos de ${MINIMO_PARA_COMPARAR} leads nos ${dias} dias anteriores com estes filtros.`;
}

// ---------- Tabelas (alternativa acessível aos gráficos) ----------
function tabela(el, colunas, linhas) {
  el.innerHTML = `<table><thead><tr>${colunas.map((c) => `<th scope="col"${c.num ? ' class="num"' : ''}>${c.t}</th>`).join('')}</tr></thead>
    <tbody>${linhas.map((l) => `<tr>${l.map((v, i) => `<td${colunas[i].num ? ' class="num"' : ''}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

// ---------- Desenho ----------
let ultimo = null;

function desenhar(m, dias) {
  renderKpis(m.kpis, dias);

  // Funil
  const topo = m.funil[0]?.total || 0;
  barrasH($('#g-funil'), m.funil.map((e, i) => {
    const anterior = i ? m.funil[i - 1].total : null;
    return {
      rotulo: e.nome, valor: e.total, texto: fmt.n(e.total), classe: `etapa-${e.etapa}`,
      nota: i ? `${fmt.pct(anterior ? e.total / anterior : null)} da etapa anterior · ${fmt.pct(topo ? e.total / topo : null)} do total` : null,
      detalhes: [['Leads nesta etapa', fmt.n(e.total)], ...(i ? [['Avançaram da etapa anterior', fmt.pct(anterior ? e.total / anterior : null)]] : [])],
    };
  }), { maxValor: topo });
  tabela($('[data-cartao=funil] .tabela'), [{ t: 'Etapa' }, { t: 'Leads', num: true }, { t: '% do total', num: true }],
    m.funil.map((e) => [e.nome, fmt.n(e.total), fmt.pct(topo ? e.total / topo : null)]));

  // Diário com média móvel de 7 dias
  const ext = m.diarioEstendido;
  const deslocamento = ext.length - m.diario.length;
  const pontos = m.diario.map((d, i) => {
    const j = i + deslocamento;
    const janela = j >= 6 ? ext.slice(j - 6, j + 1) : null;
    return { x: d.dia, y: d.leads, media: janela ? janela.reduce((s, p) => s + p.leads, 0) / 7 : null };
  });
  colunasComMedia($('#g-diario'), pontos, {
    formatX: fmt.dia, formatXLongo: fmt.diaLongo, nomeY: 'Leads no dia', nomeMedia: 'Média de 7 dias',
  });
  tabela($('[data-cartao=diario] .tabela'), [{ t: 'Dia' }, { t: 'Leads', num: true }, { t: 'Contratos', num: true }, { t: 'Média 7 dias', num: true }],
    [...m.diario].reverse().map((d) => {
      const p = pontos.find((q) => q.x === d.dia);
      return [fmt.diaLongo(d.dia), d.leads, d.contratos, p.media == null ? '—' : p.media.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })];
    }));

  // Origens: conversão
  const origens = [...m.origens].sort((a, b) => (b.conversao ?? 0) - (a.conversao ?? 0));
  barrasH($('#g-origens'), origens.map((o) => ({
    rotulo: o.origem, valor: o.conversao ?? 0, texto: fmt.pct(o.conversao),
    nota: `${fmt.n(o.leads)} leads · ${o.gasto ? `${fmt.brl2(o.cpl)} por lead` : 'sem custo de mídia'}`,
    detalhes: [['Leads', fmt.n(o.leads)], ['Contratos', fmt.n(o.contratos)], ['Conversão', fmt.pct(o.conversao)],
      ['Investimento', fmt.brl(o.gasto)], ['Custo por lead', o.gasto ? fmt.brl2(o.cpl) : '—'],
      ['Custo por contrato', o.gasto && o.contratos ? fmt.brl(o.custo_contrato) : '—']],
  })), { larguraRotulo: 150 });
  tabela($('[data-cartao=origens] .tabela'),
    [{ t: 'Origem' }, { t: 'Leads', num: true }, { t: 'Contratos', num: true }, { t: 'Conversão', num: true },
     { t: 'Investimento', num: true }, { t: 'Custo/lead', num: true }, { t: 'Custo/contrato', num: true }],
    origens.map((o) => [o.origem, fmt.n(o.leads), fmt.n(o.contratos), fmt.pct(o.conversao), fmt.brl(o.gasto),
      o.gasto ? fmt.brl2(o.cpl) : '—', o.gasto && o.contratos ? fmt.brl(o.custo_contrato) : '—']));

  // Áreas
  barrasH($('#g-areas'), m.areas.map((a) => ({
    rotulo: a.area, valor: a.contratos, texto: fmt.n(a.contratos),
    nota: `${fmt.brlCompacto(a.receita)} em honorários`,
    detalhes: [['Leads', fmt.n(a.leads)], ['Contratos', fmt.n(a.contratos)], ['Conversão', fmt.pct(a.leads ? a.contratos / a.leads : null)],
      ['Honorários', fmt.brl(a.receita)], ['Ticket médio', a.contratos ? fmt.brl(a.receita / a.contratos) : '—']],
  })), { larguraRotulo: 150 });
  tabela($('[data-cartao=areas] .tabela'),
    [{ t: 'Área' }, { t: 'Leads', num: true }, { t: 'Contratos', num: true }, { t: 'Honorários', num: true }, { t: 'Ticket médio', num: true }],
    m.areas.map((a) => [a.area, fmt.n(a.leads), fmt.n(a.contratos), fmt.brl(a.receita), a.contratos ? fmt.brl(a.receita / a.contratos) : '—']));

  // Motivos de perda
  const totalPerdidos = m.motivos.reduce((s, x) => s + x.total, 0);
  barrasH($('#g-motivos'), m.motivos.map((x) => ({
    rotulo: x.motivo, valor: x.total, texto: fmt.n(x.total),
    classe: x.motivo === 'Atendente não soube responder' ? 'destaque' : '',
    detalhes: [['Leads perdidos', fmt.n(x.total)], ['Parcela das perdas', fmt.pct(totalPerdidos ? x.total / totalPerdidos : null)]],
  })), { larguraRotulo: 250 });
  tabela($('[data-cartao=motivos] .tabela'), [{ t: 'Motivo' }, { t: 'Leads', num: true }, { t: '% das perdas', num: true }],
    m.motivos.map((x) => [x.motivo, fmt.n(x.total), fmt.pct(totalPerdidos ? x.total / totalPerdidos : null)]));
}

// ---------- Filtros e eventos ----------
const form = $('#filtros');
form.origem.append(...ORIGENS.map((o) => new Option(o, o)));
form.area.append(...AREAS.map((a) => new Option(a, a)));

function lerFiltros() {
  return { dias: Number(form.dias.value), origem: form.origem.value || null, area: form.area.value || null };
}

async function atualizar() {
  const filtros = lerFiltros();
  document.body.classList.add('carregando');
  try {
    ultimo = { m: await buscarMetricas(filtros), dias: filtros.dias };
    $('#erro').hidden = true;
    desenhar(ultimo.m, ultimo.dias);
  } catch (e) {
    console.error(e);
    $('#erro').textContent = `Não foi possível carregar os dados: ${e.message || e}`;
    $('#erro').hidden = false;
  } finally {
    document.body.classList.remove('carregando');
  }
}

form.addEventListener('change', atualizar);

document.querySelectorAll('.alternar').forEach((botao) => {
  botao.addEventListener('click', () => {
    const cartao = botao.closest('.cartao');
    const verTabela = botao.getAttribute('aria-pressed') !== 'true';
    botao.setAttribute('aria-pressed', verTabela);
    botao.textContent = verTabela ? 'Ver gráfico' : 'Ver tabela';
    $('.grafico', cartao).hidden = verTabela;
    $('.tabela', cartao).hidden = !verTabela;
  });
});

let espera;
window.addEventListener('resize', () => {
  clearTimeout(espera);
  espera = setTimeout(() => ultimo && desenhar(ultimo.m, ultimo.dias), 150);
});

$('#fonte').textContent = usarSupabase ? 'Dados do Supabase' : 'Modo demonstração · dados fictícios';
atualizar();
