import { invoke, router, view } from '@forge/bridge';
import { layout } from '../engine/layout';
import { WAITING_STATES as WAITING, attentionOrder, proofOf, topBand } from '../engine/report';

const NAMES = ['Very low', 'Low', 'Medium', 'High', 'Very high'];
const STATE_LABELS = { waiting: 'Waiting', outdated: 'Review again', changes: 'Sent back', approved: 'Approved', 'not-needed': 'Not needed' };
const LEVELS = {
  humans: { cls: 'humans', label: 'Humans only', icon: 'M2 2h8v8H2z' },
  review: { cls: 'review', label: 'Needs review', icon: 'M6 1l5 9H1z' },
  cleared: { cls: 'clear', label: 'Cleared', icon: 'M1.5 6.5l3 3 6-7' },
};
const SVG_TAGS = ['svg', 'g', 'line', 'circle', 'text', 'title', 'path', 'rect', 'defs', 'linearGradient', 'stop'];
/** The highest risk the ranking produces in practice; arcs are drawn against it. */
const RISK_SCALE = 0.65;
const PAGE = 8;

// Text from Jira is only ever added as text, never as HTML.
function el(tag, attributes = {}, ...children) {
  const svg = SVG_TAGS.includes(tag);
  const node = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name === 'style') {
      // Jira's Custom UI blocks style attributes, but setting properties from script is allowed.
      for (const part of value.split(';')) {
        const at = part.indexOf(':');
        if (at > 0) node.style.setProperty(part.slice(0, at).trim(), part.slice(at + 1).trim());
      }
    } else {
      node.setAttribute(name, value);
    }
  }
  node.append(...children.filter((c) => c !== null && c !== false && c !== undefined));
  return node;
}

const percent = (x) => `${Math.round(100 * x)}%`;
const open = (key) => router.open(`/browse/${key}`);
const calm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function countUp(node, to, render, ms = 750) {
  if (calm() || !to) {
    node.textContent = render(to);
    return;
  }
  const start = performance.now();
  node.textContent = render(0);
  const tick = (now) => {
    const t = Math.min(1, (now - start) / ms);
    node.textContent = render(to * (1 - Math.pow(1 - t, 3)));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function ticketLink(key) {
  const link = el('a', { href: '#' }, key);
  link.addEventListener('click', (event) => {
    event.preventDefault();
    open(key);
  });
  return link;
}

// The icon repeats the label, so colour is never the only signal.
function levelPill(level) {
  const { cls, label, icon } = LEVELS[level];
  const shape = el('svg', { viewBox: '0 0 12 12', 'aria-hidden': 'true' },
    el('path', { d: icon, fill: level === 'cleared' ? 'none' : 'currentColor', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  return el('span', { class: `pill ${cls}` }, shape, label);
}

/** Signal bars: how much risk the ticket's riskiest area carries. */
function meter(band) {
  return el('span', { class: 'meter', role: 'img', 'aria-label': `${NAMES[band]} risk`, title: `${NAMES[band]} risk` },
    ...[0, 1, 2, 3, 4].map((i) => el('i', { class: i <= band ? 'on' : '', style: `height:${5 + i * 2.5}px` })));
}

const state = { areas: [], links: [], queue: [], selected: null, filter: 'waiting', limit: PAGE, report: undefined, sample: false, project: '' };
const refs = {};
const bandOf = () => new Map(state.areas.map((a) => [a.name, a.band]));
const areaNamed = (name) => state.areas.find((a) => a.name === name);
const neighbours = (name) =>
  state.links.flatMap(([a, b]) => (a === name ? [b] : b === name ? [a] : [])).map(areaNamed).filter(Boolean);
const policyOf = (area) => (area.sensitive ? 'Always reviewed' : area.trusted ? 'Earned trust' : 'Standard rules');

// ---------------------------------------------------------------- proof

const HV = { w: 560, h: 330, l: 48, r: 22, t: 18, b: 46 };
const px = (x) => HV.l + x * (HV.w - HV.l - HV.r);
const py = (y) => HV.t + (1 - y) * (HV.h - HV.t - HV.b);

function curveChart(proof) {
  const tip = el('div', { class: 'tip', hidden: '' });
  const show = (spot, text) => {
    tip.textContent = text;
    tip.style.left = `${(100 * px(spot.x)) / HV.w}%`;
    tip.style.top = `${(100 * py(spot.y)) / HV.h}%`;
    tip.hidden = false;
  };
  const hide = () => {
    tip.hidden = true;
  };
  const hover = (node, spot, text) => {
    node.addEventListener('pointerenter', () => show(spot, text));
    node.addEventListener('pointerleave', hide);
    node.addEventListener('focus', () => show(spot, text));
    node.addEventListener('blur', hide);
  };

  const svg = el('svg', { class: 'curve', viewBox: `0 0 ${HV.w} ${HV.h}`, role: 'img',
    'aria-label': `At the ${proof.stance} level a person reviews ${percent(proof.current.x)} of tickets and sees ${percent(proof.current.y)} of the problems. Reviewing at random would see ${percent(proof.current.x)}.` });

  svg.append(el('defs', {},
    el('linearGradient', { id: 'fill', x1: '0', y1: '0', x2: '0', y2: '1' },
      el('stop', { offset: '0', 'stop-color': 'var(--mint)', 'stop-opacity': '0.38' }),
      el('stop', { offset: '1', 'stop-color': 'var(--mint)', 'stop-opacity': '0' }))));

  const grid = el('g', { class: 'axis' });
  for (const v of [0, 0.25, 0.5, 0.75, 1]) {
    grid.append(el('line', { x1: px(0), x2: px(1), y1: py(v), y2: py(v), class: v === 0 ? 'base' : '' }),
      el('text', { x: px(0) - 9, y: py(v) + 4, 'text-anchor': 'end' }, percent(v)),
      el('text', { x: px(v), y: py(0) + 18, 'text-anchor': 'middle' }, percent(v)));
  }
  grid.append(
    el('text', { x: (px(0) + px(1)) / 2, y: HV.h - 6, 'text-anchor': 'middle', class: 'title' }, 'Share of tickets a person reviews'),
    el('text', { x: 12, y: (py(0) + py(1)) / 2, 'text-anchor': 'middle', class: 'title', transform: `rotate(-90 12 ${(py(0) + py(1)) / 2})` }, 'Share of problems seen'));
  svg.append(grid);

  svg.append(el('line', { class: 'chance', x1: px(0), y1: py(0), x2: px(1), y2: py(1) }),
    el('text', { class: 'label dim', x: px(0.72), y: py(0.72) + 22, 'text-anchor': 'start' }, 'Random review'));

  const pts = proof.points;
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  svg.append(el('path', { class: 'area', d: `${line} L${px(last.x).toFixed(1)} ${py(0)} L${px(0)} ${py(0)} Z`, fill: 'url(#fill)' }),
    el('path', { class: 'vouch', d: line, pathLength: '1', fill: 'none' }));

  const c = proof.current;
  svg.append(
    el('line', { class: 'guide', x1: px(c.x), x2: px(c.x), y1: py(c.y), y2: py(0) }),
    el('line', { class: 'guide', x1: px(0), x2: px(c.x), y1: py(c.y), y2: py(c.y) }));

  const level = (p) => `Level ${p.threshold}`;
  for (const p of pts.slice(1)) {
    const dot = el('circle', { class: 'pt', cx: px(p.x), cy: py(p.y), r: 4, tabindex: '0', role: 'img',
      'aria-label': `${level(p)}: reviews ${p.held} tickets, sees ${p.caught} problems` });
    hover(dot, p, `${level(p)}: reviews ${p.held}, sees ${p.caught} of ${proof.problems} problems`);
    svg.append(dot);
  }

  const flip = c.x > 0.55;
  svg.append(
    el('circle', { class: 'now-halo', cx: px(c.x), cy: py(c.y), r: 11 }),
    el('circle', { class: 'now', cx: px(c.x), cy: py(c.y), r: 6 }),
    el('text', { class: 'label mint', x: px(c.x) + (flip ? -14 : 14), y: py(c.y) + 24, 'text-anchor': flip ? 'end' : 'start' }, `${proof.stance} rules`));

  if (proof.priority) {
    const p = proof.priority;
    const left = p.x > 0.7;
    const mark = el('rect', { class: 'prio', x: px(p.x) - 5, y: py(p.y) - 5, width: 10, height: 10, transform: `rotate(45 ${px(p.x)} ${py(p.y)})`, tabindex: '0', role: 'img',
      'aria-label': `Hold High priority: reviews ${p.held} tickets, sees ${p.caught} problems` });
    hover(mark, p, `Hold High priority: reviews ${p.held}, sees ${p.caught} of ${proof.problems} problems`);
    svg.append(mark, el('text', { class: 'label slate', x: px(p.x) + (left ? -12 : 12), y: py(p.y) + 4, 'text-anchor': left ? 'end' : 'start' }, 'Priority rule'));
  }
  return el('div', { class: 'chart' }, svg, tip);
}

function proofTable(proof) {
  const rows = [...proof.points.slice(1).map((p) => [`Level ${p.threshold}`, p]), ...(proof.priority ? [['Hold High priority', proof.priority]] : [])];
  return el('details', { class: 'numbers' },
    el('summary', {}, 'Show the numbers'),
    el('table', {},
      el('tr', {}, ...['Rule', 'Tickets reviewed', 'Problems seen'].map((h) => el('th', {}, h))),
      ...rows.map(([name, p]) => el('tr', {}, el('td', {}, name), el('td', {}, `${p.held} of ${proof.tickets}`), el('td', {}, `${p.caught} of ${proof.problems}`)))));
}

function figure(label, sub, to, render) {
  const value = el('strong', {}, render(0));
  countUp(value, to, render);
  return el('div', { class: 'fig' }, value, el('span', { class: 'what' }, label), el('span', { class: 'sub' }, sub));
}

function proofBody(proof) {
  const { current: c, lift } = proof;
  const liftText = lift === null ? 'Nothing would be held' : lift < 1 ? 'Worse than random so far' : 'Better than random review';
  const reviewed = el('em', {}, percent(c.x));
  const seen = el('em', {}, percent(c.y));
  countUp(reviewed, c.x * 100, (n) => `${Math.round(n)}%`);
  countUp(seen, c.y * 100, (n) => `${Math.round(n)}%`);
  return [
    el('div', { class: 'copy' },
      el('p', { class: 'kicker' }, `If Vouch had run on your last ${proof.tickets} tickets`),
      el('h2', { class: 'claim' }, 'A person reviews ', reviewed, ' and sees ', seen, ' of the problems.'),
      el('div', { class: 'figs' },
        figure('Reviewed', `${c.held} of ${proof.tickets} tickets`, c.x * 100, (n) => `${Math.round(n)}%`),
        figure('Problems seen', `${c.caught} of ${proof.problems}`, c.y * 100, (n) => `${Math.round(n)}%`),
        figure('Versus chance', liftText, lift ?? 0, (n) => (lift === null ? '-' : `${n.toFixed(1)}x`))),
      el('p', { class: 'fine' }, `Each ticket is judged using only the tickets before it. Reviewing the same number at random would see about ${percent(c.x)}.`),
      proofTable(proof)),
    el('div', { class: 'plot' },
      curveChart(proof),
      el('div', { class: 'keys light' },
        el('span', {}, el('i', { class: 'k-line' }), 'Vouch, at each level'),
        el('span', {}, el('i', { class: 'k-diamond' }), 'Hold High priority'),
        el('span', {}, el('i', { class: 'k-dash' }), 'Random review'))),
  ];
}

function drawHero() {
  const report = state.report;
  let body;
  if (report === undefined) {
    body = [el('div', { class: 'copy' }, el('div', { class: 'sk w40' }), el('div', { class: 'sk w90 tall' }), el('div', { class: 'sk w70' })), el('div', { class: 'plot' }, el('div', { class: 'sk block' }))];
  } else if (report === 'error') {
    body = [el('div', { class: 'copy wide' }, el('p', { class: 'kicker' }, 'Replay'), el('h2', { class: 'claim' }, 'The replay is not available right now.'), el('p', { class: 'fine' }, 'The queue and risk graph below still work. Try refreshing in a moment.'))];
  } else if (report === null) {
    body = [el('div', { class: 'copy wide' },
      el('p', { class: 'kicker' }, 'Replay'),
      el('h2', { class: 'claim' }, 'Not enough history to measure yet.'),
      el('p', { class: 'fine' }, 'Vouch needs about ten tickets and three that caused a problem before a replay means anything. Link tickets to the incidents they caused, or label them caused-incident. Sample data can be added from the Vouch page under Apps.'))];
  } else {
    body = proofBody(report);
  }
  refs.hero.className = `hero${report && report !== 'error' ? '' : ' plain'}`;
  refs.hero.replaceChildren(...body);
}

// ---------------------------------------------------------------- open work

function band(rows) {
  const count = (level) => rows.filter((r) => r.level === level).length;
  const parts = ['humans', 'review', 'cleared'].map((level) => ({ level, label: LEVELS[level].label, n: count(level), cls: LEVELS[level].cls }));
  const incidentAreas = state.areas.filter((a) => a.incidents.length > 0).length;
  const extra = [
    [rows.filter((r) => r.state === 'approved').length, 'approved'],
    [rows.filter((r) => r.agent).length, 'assigned to agents'],
    [incidentAreas, 'areas with past incidents'],
  ];
  return el('section', { class: 'band', 'aria-label': 'Open work by decision' },
    el('div', { class: 'bandtop' }, el('h2', {}, 'Open work'), el('span', { class: 'muted' }, `${rows.length} open ticket${rows.length === 1 ? '' : 's'}`)),
    el('div', { class: 'bar', role: 'img', 'aria-label': parts.map((p) => `${p.n} ${p.label}`).join(', ') },
      ...parts.filter((p) => p.n > 0).map((p) => el('div', { class: `seg ${p.cls}`, style: `flex-grow:${p.n}`, title: `${p.label}: ${p.n}` }))),
    el('div', { class: 'keys' },
      ...parts.map((p) => el('span', {}, el('i', { class: `dot ${p.cls}` }), `${p.label} `, el('b', {}, String(p.n)))),
      ...extra.map(([n, label]) => el('span', { class: 'muted' }, el('b', {}, String(n)), ` ${label}`))));
}

// ---------------------------------------------------------------- queue

function visibleQueue() {
  let rows = state.queue;
  if (state.filter === 'waiting') rows = rows.filter((r) => WAITING.includes(r.state));
  if (state.filter === 'agents') rows = rows.filter((r) => r.agent);
  if (state.selected) rows = rows.filter((r) => r.areas.includes(state.selected));
  const bands = bandOf();
  return attentionOrder(rows, (r) => topBand(r.areas, bands));
}

function drawQueue() {
  const rows = visibleQueue();
  const bands = bandOf();
  const shown = rows.slice(0, state.limit);
  const list = el('ul', { class: 'plan' });
  shown.forEach((r, i) => {
    const risk = topBand(r.areas, bands);
    list.append(el('li', { class: 'row', style: `animation-delay:${Math.min(i, 8) * 28}ms` },
      el('div', { class: 'rowtop' }, ticketLink(r.key), levelPill(r.level), el('span', { class: 'pill neutral' }, STATE_LABELS[r.state]),
        r.agent ? el('span', { class: 'pill neutral' }, 'Agent') : null, meter(risk)),
      el('p', { class: 'title' }, r.summary),
      r.reason ? el('p', { class: 'why' }, r.reason) : null,
      r.areas.length
        ? el('div', { class: 'tags' }, ...r.areas.map((area) => {
            const chip = el('button', { class: 'chip', type: 'button' }, area);
            chip.addEventListener('click', () => select(area));
            return chip;
          }))
        : null));
  });
  if (rows.length === 0) {
    list.append(el('li', { class: 'empty' },
      state.filter === 'waiting' && !state.selected ? 'Nothing is waiting for a person.' : 'No tickets match.'));
  } else if (rows.length > shown.length) {
    const more = el('button', { class: 'more', type: 'button' }, `Show ${Math.min(PAGE, rows.length - shown.length)} more (${rows.length - shown.length} left)`);
    more.addEventListener('click', () => {
      state.limit += PAGE;
      drawQueue();
    });
    list.append(el('li', { class: 'morewrap' }, more));
  }
  refs.list.replaceWith(list);
  refs.list = list;
  refs.count.textContent = `${rows.length} ticket${rows.length === 1 ? '' : 's'}${state.selected ? ` in ${state.selected}` : ''}`;
  refs.chips.forEach(([value, chip]) => chip.classList.toggle('on', state.filter === value));
}

// ---------------------------------------------------------------- risk flow

const MAP = { w: 600, h: 440 };

function drawMap() {
  const places = layout(state.areas.map((a) => a.name), state.links, MAP.w, MAP.h, 58);
  const at = new Map(places.map((p) => [p.name, p]));
  const most = Math.max(1, ...state.areas.map((a) => a.tickets));
  const svg = el('svg', { viewBox: `0 0 ${MAP.w} ${MAP.h}`, role: 'group', 'aria-label': 'Areas by risk' });

  refs.links = [];
  for (const [one, two] of state.links) {
    // Drawn from the riskier area to the calmer one, so the dashes move the way risk spreads.
    const [from, to] = areaNamed(one).risk >= areaNamed(two).risk ? [one, two] : [two, one];
    const a = at.get(from);
    const b = at.get(to);
    const bend = 0.14 * Math.hypot(b.x - a.x, b.y - a.y);
    const nx = -(b.y - a.y) / Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    const ny = (b.x - a.x) / Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    const cx = (a.x + b.x) / 2 + nx * bend;
    const cy = (a.y + b.y) / 2 + ny * bend;
    const flows = areaNamed(from).incidents.length > 0;
    const path = el('path', { class: `link${flows ? ' flows' : ''}`, d: `M${a.x} ${a.y} Q${cx} ${cy} ${b.x} ${b.y}`, fill: 'none' });
    refs.links.push([from, to, path]);
    svg.append(path);
  }

  refs.nodes = new Map();
  for (const area of state.areas) {
    const { x, y } = at.get(area.name);
    const r = 17 + 17 * Math.sqrt(area.tickets / most);
    const circumference = 2 * Math.PI * r;
    const arc = area.risk > 0 ? Math.max(0.05, Math.min(1, area.risk / RISK_SCALE)) : 0;
    const waiting = area.waiting.length;
    const glyph = area.sensitive ? 'M3 5V3.6a2 2 0 014 0V5M2 5h6v4.4H2z' : area.trusted ? 'M2 5.4l2 2 4-4.6' : null;
    const node = el('g', { class: 'node', tabindex: '0', role: 'button', 'aria-label': `${area.name}, ${NAMES[area.band]} risk, ${area.incidents.length} past incidents, ${waiting} waiting` },
      el('title', {}, `${area.name}: ${NAMES[area.band]} risk (${percent(area.risk)}), ${area.incidents.length} past incidents, ${waiting} waiting`),
      el('circle', { class: 'hit', cx: x, cy: y, r: r + 10 }),
      el('circle', { class: 'face', cx: x, cy: y, r }),
      el('circle', { class: 'track', cx: x, cy: y, r }),
      arc
        ? el('circle', { class: `arc band-${area.band}`, cx: x, cy: y, r, transform: `rotate(-90 ${x} ${y})`,
            style: `--len:${(arc * circumference).toFixed(1)}px;--c:${circumference.toFixed(1)}px` })
        : null,
      el('text', { class: 'count', x, y: y + 4.5 }, String(area.incidents.length)),
      el('text', { class: 'name', x, y: y + r + 17 }, area.name),
      glyph
        ? el('g', { class: 'mark', transform: `translate(${x + r * 0.72 - 8} ${y + r * 0.72 - 8})` },
            el('circle', { cx: 8, cy: 8, r: 9 }),
            el('path', { d: glyph, transform: 'translate(3 3) scale(.9)', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }))
        : null,
      waiting
        ? el('g', { class: 'badge' }, el('circle', { cx: x + r * 0.75, cy: y - r * 0.75, r: 10 }),
            el('text', { x: x + r * 0.75, y: y - r * 0.75 + 4 }, String(waiting)))
        : null);
    node.addEventListener('click', () => select(area.name));
    node.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        select(area.name);
      }
    });
    refs.nodes.set(area.name, node);
    svg.append(node);
  }
  refs.svg = svg;
  return svg;
}

function mapLegend() {
  return el('div', { class: 'legend' },
    el('span', { class: 'ramp' }, 'Lower risk', ...[0, 1, 2, 3, 4].map((i) => el('i', { class: `swatch band-${i}` })), 'Higher'),
    el('span', {}, 'Arc: how much risk'),
    el('span', {}, 'Number: past incidents'),
    el('span', {}, el('i', { class: 'swatch wait' }), 'Waiting for a person'));
}

// ---------------------------------------------------------------- side panel

function hotspots() {
  const ranked = [...state.areas].sort((a, b) => b.risk - a.risk || b.tickets - a.tickets).slice(0, 6);
  return el('div', { class: 'hot' },
    el('ol', {}, ...ranked.map((area) => {
      const row = el('button', { type: 'button', class: 'spot' },
        el('span', { class: 'sname' }, area.name),
        el('span', { class: 'sbar', 'aria-hidden': 'true' }, el('i', { class: `band-${area.band}`, style: `width:${Math.max(3, Math.min(100, (100 * area.risk) / RISK_SCALE))}%` })),
        el('span', { class: 'sband' }, NAMES[area.band]),
        el('span', { class: 'sfact muted' }, `${area.incidents.length} incident${area.incidents.length === 1 ? '' : 's'}${area.waiting.length ? `, ${area.waiting.length} waiting` : ''}`));
      row.addEventListener('click', () => select(area.name));
      return el('li', {}, row);
    })));
}

function reasonFor(area) {
  const own = area.incidents.length;
  const near = neighbours(area.name);
  const risky = near.filter((n) => n.incidents.length > 0);
  if (own > 0) {
    return `${own} past incident${own === 1 ? '' : 's'} here${risky.length ? `, and risk also flows in from ${risky.map((n) => n.name).join(', ')}` : ''}.`;
  }
  if (risky.length) return `No incidents of its own. Its risk comes from sharing tickets with ${risky.map((n) => n.name).join(', ')}.`;
  return 'No incidents recorded here or in linked areas, so it sits at the baseline.';
}

function detail(area) {
  const list = (tickets) => el('ul', {}, ...tickets.slice(0, 5).map((t) => el('li', {}, ticketLink(t.key), ` ${t.summary}`)));
  const near = neighbours(area.name);
  return el('div', { class: 'detail' },
    el('div', { class: 'dhead' },
      el('h2', {}, area.name),
      el('span', { class: `pill band-tag b${area.band}` }, `${NAMES[area.band]} risk`),
      el('span', { class: 'pill neutral' }, policyOf(area))),
    el('p', { class: 'reason' }, reasonFor(area)),
    el('div', { class: 'trio' },
      el('div', {}, el('strong', {}, percent(area.risk)), el('span', { class: 'muted' }, 'estimated risk')),
      el('div', {}, el('strong', {}, String(area.incidents.length)), el('span', { class: 'muted' }, 'past incidents')),
      el('div', {}, el('strong', {}, String(area.waiting.length)), el('span', { class: 'muted' }, 'waiting'))),
    near.length
      ? el('div', {}, el('h3', {}, 'Linked areas'),
          el('div', { class: 'tags' }, ...near.map((n) => {
            const chip = el('button', { class: 'chip', type: 'button' }, el('i', { class: `swatch band-${n.band}` }), n.name);
            chip.addEventListener('click', () => select(n.name));
            return chip;
          })))
      : null,
    el('h3', {}, `Past incidents (${area.incidents.length})`),
    area.incidents.length ? list(area.incidents) : el('p', { class: 'muted' }, 'None recorded.'));
}

function drawSide() {
  const area = areaNamed(state.selected);
  refs.sideTitle.textContent = area ? 'Area detail' : 'Hotspots';
  refs.insight.replaceChildren(area ? detail(area) : hotspots());
}

function select(name) {
  state.selected = state.selected === name ? null : name;
  state.limit = PAGE;
  const near = new Set(state.selected ? neighbours(state.selected).map((n) => n.name) : []);
  refs.nodes.forEach((node, key) => {
    node.classList.toggle('selected', key === state.selected);
    node.classList.toggle('near', near.has(key));
  });
  refs.links.forEach(([from, to, path]) => path.classList.toggle('hotlink', state.selected === from || state.selected === to));
  refs.svg.classList.toggle('dim', Boolean(state.selected));
  refs.clear.hidden = !state.selected;
  refs.clear.textContent = state.selected ? `${state.selected}: show all` : '';
  drawSide();
  drawQueue();
}

// ---------------------------------------------------------------- page

function header(data) {
  const mark = el('svg', { class: 'logo', viewBox: '0 0 32 32', 'aria-hidden': 'true' },
    el('rect', { width: 32, height: 32, rx: 8, fill: '#0a1b36' }),
    el('path', { d: 'M9 16.5l4.8 4.8L23 11', fill: 'none', stroke: '#4be0a8', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return el('header', { class: 'head' }, mark,
    el('div', {}, el('h1', {}, 'Where human review matters'), el('p', { class: 'muted' }, 'Vouch spends a person\'s attention on the work most likely to cause a problem.')),
    data.project ? el('span', { class: 'proj' }, `Project ${data.project}`) : null);
}

function draw(data) {
  const app = document.getElementById('app');
  Object.assign(state, { areas: data.areas, links: data.links, queue: data.queue ?? [], selected: null, filter: 'waiting', limit: PAGE, sample: Boolean(data.sample), project: data.project ?? '' });
  const rows = state.queue;
  if (state.areas.length === 0 && rows.length === 0) {
    app.replaceChildren(header(data), el('p', { class: 'empty' }, 'No tickets yet. Add some work, or load sample data from the Vouch page under Apps.'));
    return;
  }

  refs.hero = el('section', { class: 'hero', 'aria-label': 'What Vouch would have caught' });
  refs.count = el('span', { class: 'muted' });
  refs.list = el('ul', { class: 'plan' });
  refs.clear = el('button', { class: 'chip on', type: 'button', hidden: '' });
  refs.clear.addEventListener('click', () => select(state.selected));
  refs.chips = [['waiting', 'Waiting for a person'], ['agents', 'Agent work'], ['all', 'All open']].map(([value, label]) => {
    const chip = el('button', { class: 'chip', type: 'button' }, label);
    chip.addEventListener('click', () => {
      state.filter = value;
      state.limit = PAGE;
      drawQueue();
    });
    return [value, chip];
  });
  refs.sideTitle = el('h2', {});
  refs.insight = el('div', {});

  const queue = el('section', { class: 'panel' },
    el('header', {}, el('div', {}, el('h2', {}, 'Attention plan'), refs.count), el('div', { class: 'chips' }, ...refs.chips.map(([, chip]) => chip))),
    refs.list);

  const side = state.areas.length
    ? el('div', { class: 'side' },
        el('section', { class: 'panel' },
          el('header', {}, el('h2', {}, 'Risk flow'), refs.clear),
          el('p', { class: 'explain' }, 'Risk spreads along links. An area that shares tickets with one that keeps failing inherits part of its risk.'),
          el('div', { class: 'stage' }, drawMap()),
          mapLegend()),
        el('section', { class: 'panel' }, el('header', {}, refs.sideTitle), refs.insight))
    : el('section', { class: 'panel' }, el('p', { class: 'empty' }, 'Add components or labels to tickets to see how risk flows between areas.'));

  app.replaceChildren(
    header(data),
    data.sample ? el('p', { class: 'note' }, 'This includes made-up sample tickets. It shows how the page works and is not evidence about your team.') : null,
    refs.hero,
    band(rows),
    el('div', { class: 'grid' }, queue, side));
  if (state.areas.length) drawSide();
  drawHero();
  drawQueue();
}

function loadReport() {
  invoke('getReport')
    .then((report) => {
      state.report = proofOf(report);
      drawHero();
    })
    .catch(() => {
      state.report = 'error';
      drawHero();
    });
}

view.theme.enable().catch(() => {});
invoke('getMap')
  .then((data) => {
    draw(data);
    if (document.getElementById('app').contains(refs.hero)) loadReport();
  })
  .catch(() => {
    document.getElementById('app').replaceChildren(el('p', {}, 'Vouch could not load this project. Try refreshing.'));
  });
