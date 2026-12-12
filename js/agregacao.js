// Mesma agregação da função SQL metricas_dashboard, usada no modo demonstração.
// Devolve exatamente o mesmo formato de JSON, então o resto do app não sabe
// (nem precisa saber) de onde vieram os dados.

import { ETAPAS } from './constantes.js';
import { isoDia } from './dados-demo.js';

const somarDias = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return isoDia(new Date(y, m - 1, d + n));
};

function mediana(valores) {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(v.length / 2);
  return v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2;
}

const div = (a, b) => (b ? a / b : null);

export function agregar({ leads, gastos }, { dias = 30, origem = null, area = null, fim }) {
  const ini = somarDias(fim, -(dias - 1));
  const iniAnt = somarDias(fim, -(2 * dias - 1));
  const fimAnt = somarDias(fim, -dias);
  const noAtual = (d) => d >= ini && d <= fim;
  const noAnterior = (d) => d >= iniAnt && d <= fimAnt;

  const passaFiltro = (l) => (!origem || l.origem === origem) && (!area || l.area === area);
  const atual = leads.filter((l) => noAtual(l.dia) && passaFiltro(l));
  const anterior = leads.filter((l) => noAnterior(l.dia) && passaFiltro(l));

  // Gasto rateado: a mídia é comprada por origem, não por área.
  function gastoRateado(noPeriodo, filtrados) {
    const porOrigem = {};
    for (const g of gastos) {
      if (!noPeriodo(g.dia) || (origem && g.origem !== origem)) continue;
      porOrigem[g.origem] = (porOrigem[g.origem] || 0) + g.valor;
    }
    const res = {};
    for (const [o, valor] of Object.entries(porOrigem)) {
      const total = leads.filter((l) => noPeriodo(l.dia) && l.origem === o).length;
      const fatia = filtrados.filter((l) => l.origem === o).length;
      res[o] = total ? (valor * fatia) / total : 0;
    }
    return res;
  }

  function kpis(lista, noPeriodo) {
    const contratos = lista.filter((l) => l.status === 'ganho').length;
    const gasto = Object.values(gastoRateado(noPeriodo, lista)).reduce((a, b) => a + b, 0);
    return {
      leads: lista.length,
      contratos,
      receita: lista.reduce((s, l) => s + (l.valor_contrato || 0), 0),
      resposta_mediana_seg: mediana(lista.map((l) => l.primeira_resposta_seg)),
      conversao: div(contratos, lista.length),
      gasto,
      cpl: gasto ? div(gasto, lista.length) : null,
    };
  }

  const gastoAtual = gastoRateado(noAtual, atual);

  const diario = [];
  for (let i = 0; i < dias; i++) {
    const d = somarDias(ini, i);
    const doDia = atual.filter((l) => l.dia === d);
    diario.push({ dia: d, leads: doDia.length, contratos: doDia.filter((l) => l.status === 'ganho').length });
  }

  const agrupar = (chave) => {
    const g = {};
    for (const l of atual) (g[l[chave]] ||= []).push(l);
    return g;
  };

  const origens = Object.entries(agrupar('origem')).map(([o, lista]) => {
    const contratos = lista.filter((l) => l.status === 'ganho').length;
    const gasto = gastoAtual[o] || 0;
    return {
      origem: o, leads: lista.length, contratos, gasto,
      conversao: div(contratos, lista.length), cpl: gasto ? div(gasto, lista.length) : null, custo_contrato: div(gasto, contratos),
    };
  }).sort((a, b) => b.leads - a.leads);

  const areas = Object.entries(agrupar('area')).map(([a, lista]) => ({
    area: a, leads: lista.length,
    contratos: lista.filter((l) => l.status === 'ganho').length,
    receita: lista.reduce((s, l) => s + (l.valor_contrato || 0), 0),
  })).sort((a, b) => b.contratos - a.contratos);

  const contMotivos = {};
  for (const l of atual) if (l.status === 'perdido') contMotivos[l.motivo_perda] = (contMotivos[l.motivo_perda] || 0) + 1;
  const motivos = Object.entries(contMotivos).map(([motivo, total]) => ({ motivo, total })).sort((a, b) => b.total - a.total);

  return {
    periodo: { inicio: ini, fim },
    kpis: { ...kpis(atual, noAtual), anterior: kpis(anterior, noAnterior) },
    funil: ETAPAS.map((nome, i) => ({ etapa: i + 1, nome, total: atual.filter((l) => l.etapa >= i + 1).length })),
    diario,
    origens,
    areas,
    motivos,
  };
}
