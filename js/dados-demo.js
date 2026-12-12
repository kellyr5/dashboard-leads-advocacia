// Gera os mesmos dados fictícios de supabase/02_dados_teste.sql, direto no navegador.
// Assim o dashboard funciona no GitHub Pages sem precisar de banco.

import { ORIGENS, AREAS } from './constantes.js';

// Gerador pseudoaleatório com semente fixa (mulberry32): mesmos dados a cada carga.
function gerador(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function escolher(r, pesos) {
  let acc = 0;
  for (const [valor, peso] of pesos) {
    acc += peso;
    if (r < acc) return valor;
  }
  return pesos[pesos.length - 1][0];
}

const PESO_ORIGEM = [['Meta Ads', 0.40], ['Instagram orgânico', 0.25], ['Google Ads', 0.20], ['Indicação', 0.10], ['Site', 0.05]];
const PESO_AREA = [['Trabalhista', 0.30], ['Previdenciário', 0.25], ['Família', 0.20], ['Consumidor', 0.15], ['Criminal', 0.10]];
const P_QUALIFICA = { 'Indicação': 0.80, 'Google Ads': 0.62, 'Site': 0.55, 'Meta Ads': 0.46, 'Instagram orgânico': 0.40 };
const HONORARIO = { Trabalhista: 2500, Previdenciário: 1800, Família: 3500, Consumidor: 1500, Criminal: 6000 };
const GASTO_BASE = { 'Meta Ads': 180, 'Google Ads': 120, 'Instagram orgânico': 35 };

export function isoDia(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function gerarDadosDemo(hoje = new Date(), dias = 120) {
  const r = gerador(42);
  const leads = [];
  const gastos = [];

  for (let atras = dias - 1; atras >= 0; atras--) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - atras);
    const dia = isoDia(d);
    const dow = d.getDay(); // 0 = domingo
    const fator = dow === 6 ? 0.6 : dow === 0 ? 0.45 : 1;
    const n = Math.max(2, Math.round((9 + 6 * (dias - 1 - atras) / (dias - 1)) * fator + r() * 5 - 2));
    const recente = atras <= 6;

    for (let i = 0; i < n; i++) {
      const origem = escolher(r(), PESO_ORIGEM);
      const area = escolher(r(), PESO_AREA);
      const pAgenda = origem === 'Indicação' ? 0.70 : 0.55;
      const pFecha = origem === 'Indicação' ? 0.62 : 0.45;
      const etapa = r() >= P_QUALIFICA[origem] ? 1 : r() >= pAgenda ? 2 : r() >= pFecha ? 3 : 4;
      const rm = r();

      let status = 'perdido';
      let motivo = null;
      if (etapa === 4) status = 'ganho';
      else if (recente && rm < 0.6) status = 'aberto';
      else if (etapa === 1) {
        motivo = rm < 0.42 ? 'Parou de responder' : rm < 0.66 ? 'Fora da área atendida'
          : rm < 0.86 ? 'Só queria informação' : 'Atendente não soube responder';
      } else {
        motivo = rm < 0.35 ? 'Achou caro' : rm < 0.62 ? 'Fechou com outro escritório'
          : rm < 0.85 ? 'Parou de responder' : 'Transferido para humano sem retorno';
      }

      const rr = r();
      const resposta = rr < 0.92 ? 4 + Math.floor(rr * 40) : 60 + Math.floor(r() * 600);
      const valor = etapa === 4 ? Math.round(HONORARIO[area] * (0.7 + r() * 0.6) / 10) * 10 : null;

      leads.push({ dia, origem, area, etapa, status, motivo_perda: motivo, primeira_resposta_seg: resposta, valor_contrato: valor });
    }

    for (const [origem, base] of Object.entries(GASTO_BASE)) {
      gastos.push({ dia, origem, valor: Math.round(base * (0.85 + r() * 0.3) * 100) / 100 });
    }
  }
  return { leads, gastos };
}

export { ORIGENS, AREAS };
