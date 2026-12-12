// Gráficos em SVG puro, sem biblioteca: linha com colunas e barras horizontais.
// Todos têm tooltip ao passar o mouse e se redesenham ao mudar o tamanho da tela.

const NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, pai) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (pai) pai.appendChild(e);
  return e;
}

// ---------- Tooltip compartilhado ----------
const tip = document.createElement('div');
tip.className = 'tooltip';
tip.setAttribute('role', 'status');
document.body.appendChild(tip);

function mostrarTooltip(evento, titulo, linhas) {
  tip.innerHTML = `<div class="tooltip__titulo">${titulo}</div>` +
    linhas.map(([chave, valor, cor]) =>
      `<div class="tooltip__linha">${cor ? `<span class="chave" style="background:${cor}"></span>` : ''}` +
      `<span>${chave}</span><strong>${valor}</strong></div>`).join('');
  tip.classList.add('visivel');
  const { innerWidth } = window;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let x = evento.clientX + 14, y = evento.clientY - h - 12;
  if (x + w > innerWidth - 8) x = evento.clientX - w - 14;
  if (y < 8) y = evento.clientY + 16;
  tip.style.transform = `translate(${x}px, ${y}px)`;
}
function esconderTooltip() { tip.classList.remove('visivel'); }

// Teto "redondo" para o eixo e 4 divisões.
function escalaBonita(max) {
  if (max <= 0) return { teto: 4, passo: 1 };
  const bruto = max / 4;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto);
  return { teto: passo * Math.ceil(max / passo), passo };
}

// Barra com ponta arredondada de 4px e base reta.
function caminhoBarraH(x, y, w, h, r = 4) {
  r = Math.min(r, w, h / 2);
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
}
function caminhoColuna(x, base, w, h, r = 2) {
  r = Math.min(r, w / 2, h);
  const topo = base - h;
  return `M${x},${base}V${topo + r}Q${x},${topo} ${x + r},${topo}H${x + w - r}Q${x + w},${topo} ${x + w},${topo + r}V${base}Z`;
}

const cssVar = (nome) => getComputedStyle(document.documentElement).getPropertyValue(nome).trim();

// ---------- Colunas diárias + linha de média móvel ----------
// pontos: [{ x: '2026-12-01', y: 12, media: 10.4 }]
export function colunasComMedia(container, pontos, { formatX, formatXLongo, nomeY, nomeMedia }) {
  container.innerHTML = '';
  const largura = container.clientWidth || 600;
  const altura = 240;
  const m = { t: 16, r: 56, b: 28, l: 36 };
  const iw = largura - m.l - m.r, ih = altura - m.t - m.b;

  const max = Math.max(...pontos.map((p) => Math.max(p.y, p.media ?? 0)), 1);
  const { teto, passo } = escalaBonita(max);
  const banda = iw / pontos.length;
  const xCentro = (i) => m.l + banda * i + banda / 2;
  const yPos = (v) => m.t + ih - (v / teto) * ih;

  const svg = svgEl('svg', { width: largura, height: altura, viewBox: `0 0 ${largura} ${altura}`, role: 'img',
    'aria-label': `${nomeY} por dia, de ${formatX(pontos[0].x)} a ${formatX(pontos.at(-1).x)}` }, container);

  // Grade e eixo Y
  for (let v = 0; v <= teto + 1e-9; v += passo) {
    const y = yPos(v);
    svgEl('line', { x1: m.l, x2: largura - m.r, y1: y, y2: y, class: v === 0 ? 'eixo' : 'grade' }, svg);
    svgEl('text', { x: m.l - 8, y: y + 4, 'text-anchor': 'end', class: 'tick' }, svg).textContent = Math.round(v);
  }

  // Eixo X: ~6 rótulos
  const cada = Math.max(1, Math.ceil(pontos.length / (largura < 500 ? 4 : 6)));
  pontos.forEach((p, i) => {
    if ((pontos.length - 1 - i) % cada !== 0) return;
    svgEl('text', { x: xCentro(i), y: altura - 8, 'text-anchor': 'middle', class: 'tick' }, svg).textContent = formatX(p.x);
  });

  // Colunas (série 1, tom claro)
  const larguraCol = Math.max(1, Math.min(16, banda - 2));
  const gCols = svgEl('g', { class: 'colunas' }, svg);
  pontos.forEach((p, i) => {
    if (p.y <= 0) return;
    svgEl('path', { d: caminhoColuna(xCentro(i) - larguraCol / 2, yPos(0), larguraCol, yPos(0) - yPos(p.y)), class: 'coluna' }, gCols);
  });

  // Linha da média (série 2)
  const comMedia = pontos.map((p, i) => [i, p.media]).filter(([, v]) => v != null);
  const d = comMedia.map(([i, v], k) => `${k ? 'L' : 'M'}${xCentro(i)},${yPos(v)}`).join('');
  svgEl('path', { d, class: 'linha' }, svg);
  const [iFim, vFim] = comMedia.at(-1);
  svgEl('circle', { cx: xCentro(iFim), cy: yPos(vFim), r: 4, class: 'ponto' }, svg);
  svgEl('text', { x: xCentro(iFim) + 10, y: yPos(vFim) + 4, class: 'rotulo-valor' }, svg).textContent = vFim.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  // Camada de hover: linha-guia + ponto destacado
  const guia = svgEl('line', { y1: m.t, y2: m.t + ih, class: 'guia', visibility: 'hidden' }, svg);
  const destaque = svgEl('circle', { r: 4, class: 'ponto', visibility: 'hidden' }, svg);
  const alvo = svgEl('rect', { x: m.l, y: m.t, width: iw, height: ih, fill: 'transparent' }, svg);

  const corCol = cssVar('--serie-1-claro'), corLinha = cssVar('--serie-1');
  alvo.addEventListener('pointermove', (ev) => {
    const caixa = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(pontos.length - 1, Math.floor((ev.clientX - caixa.left - m.l) / banda)));
    const p = pontos[i];
    guia.setAttribute('x1', xCentro(i)); guia.setAttribute('x2', xCentro(i)); guia.setAttribute('visibility', 'visible');
    if (p.media != null) {
      destaque.setAttribute('cx', xCentro(i)); destaque.setAttribute('cy', yPos(p.media)); destaque.setAttribute('visibility', 'visible');
    } else destaque.setAttribute('visibility', 'hidden');
    mostrarTooltip(ev, formatXLongo(p.x), [
      [nomeY, p.y, corCol],
      [nomeMedia, p.media == null ? '—' : p.media.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), corLinha],
    ]);
  });
  alvo.addEventListener('pointerleave', () => {
    guia.setAttribute('visibility', 'hidden'); destaque.setAttribute('visibility', 'hidden'); esconderTooltip();
  });
}

// ---------- Barras horizontais ----------
// itens: [{ rotulo, valor, texto, nota?, classe?, detalhes: [[chave, valor]] }]
export function barrasH(container, itens, { maxValor, larguraRotulo = 168 } = {}) {
  container.innerHTML = '';
  if (!itens.length) {
    container.innerHTML = '<p class="vazio">Sem dados para estes filtros.</p>';
    return;
  }
  const largura = container.clientWidth || 500;
  const comNota = itens.some((it) => it.nota);
  const linha = comNota ? 44 : 34;
  const espessura = 20;
  const altura = itens.length * linha + 4;
  const estreito = largura < 420;
  const rotW = estreito ? Math.min(larguraRotulo, 120) : larguraRotulo;
  const folgaTexto = 76;
  const iw = Math.max(40, largura - rotW - folgaTexto);
  const max = maxValor ?? Math.max(...itens.map((it) => it.valor), 1);

  const svg = svgEl('svg', { width: largura, height: altura, viewBox: `0 0 ${largura} ${altura}`, role: 'img' }, container);
  svg.setAttribute('aria-label', itens.map((it) => `${it.rotulo}: ${it.texto}`).join('; '));


  itens.forEach((it, i) => {
    const y0 = i * linha;
    const yBarra = y0 + (comNota ? 6 : (linha - espessura) / 2);
    const w = Math.max(it.valor > 0 ? 2 : 0, (it.valor / max) * iw);
    const g = svgEl('g', { class: 'linha-barra', tabindex: 0 }, svg);
    // Linha de base só na altura da barra, para não cortar a nota embaixo
    svgEl('line', { x1: rotW, x2: rotW, y1: yBarra - 4, y2: yBarra + espessura + 4, class: 'eixo' }, g);

    svgEl('text', { x: rotW - 10, y: yBarra + espessura / 2 + 4, 'text-anchor': 'end', class: 'rotulo' }, g).textContent = it.rotulo;
    // Em tela estreita a nota ocupa a largura toda, começando na margem esquerda.
    if (it.nota) svgEl('text', { x: estreito ? 0 : rotW + 2, y: yBarra + espessura + 14, class: 'nota' }, g).textContent = it.nota;
    if (w > 0) svgEl('path', { d: caminhoBarraH(rotW + 1, yBarra, w, espessura), class: `barra ${it.classe || ''}` }, g);
    svgEl('text', { x: rotW + w + 8, y: yBarra + espessura / 2 + 4, class: 'rotulo-valor' }, g).textContent = it.texto;

    // Alvo de hover maior que a barra: a linha inteira
    const alvo = svgEl('rect', { x: 0, y: y0, width: largura, height: linha, fill: 'transparent' }, g);
    const abrir = (ev) => { g.classList.add('ativa'); mostrarTooltip(ev, it.rotulo, it.detalhes); };
    alvo.addEventListener('pointermove', abrir);
    alvo.addEventListener('pointerleave', () => { g.classList.remove('ativa'); esconderTooltip(); });
    g.addEventListener('focus', () => {
      const r = g.getBoundingClientRect();
      abrir({ clientX: r.left + rotW + w, clientY: r.top });
    });
    g.addEventListener('blur', () => { g.classList.remove('ativa'); esconderTooltip(); });
  });
}
