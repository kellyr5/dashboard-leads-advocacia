const nf = new Intl.NumberFormat('pt-BR');
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const brl2 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

export const fmt = {
  n: (v) => (v == null ? '—' : nf.format(Math.round(v))),
  brl: (v) => (v == null ? '—' : brl.format(v)),
  brl2: (v) => (v == null ? '—' : brl2.format(v)),
  pct: (v) => (v == null ? '—' : pct.format(v)),
  compacto: (v) => (v == null ? '—' : v >= 10000 ? compacto.format(v) : nf.format(Math.round(v))),
  brlCompacto: (v) => (v == null ? '—' : v >= 10000 ? 'R$ ' + compacto.format(v) : brl.format(v)),
  seg: (v) => (v == null ? '—' : v < 60 ? `${Math.round(v)} s` : `${Math.floor(v / 60)} min ${Math.round(v % 60)} s`),
  dia: (iso) => { const [, m, d] = iso.split('-'); return `${d}/${m}`; },
  diaLongo: (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' });
  },
};
