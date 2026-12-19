import { invoke, router, view } from '@forge/bridge';
import { layout } from '../engine/layout';

const WIDTH = 760;
const HEIGHT = 460;
const NAMES = ['Very low', 'Low', 'Medium', 'High', 'Very high'];
const WAITING = ['waiting', 'outdated', 'changes'];
const STATE_LABELS = { waiting: 'Waiting', outdated: 'Review again', changes: 'Sent back', approved: 'Approved', 'not-needed': 'Not needed' };
const LEVELS = {
  humans: { cls: 'humans', label: 'Humans only', icon: 'M2 2h8v8H2z' },
  review: { cls: 'review', label: 'Needs review', icon: 'M6 1l5 9H1z' },
  cleared: { cls: 'clear', label: 'Cleared', icon: 'M1.5 6.5l3 3 6-7' },
};
const SVG_TAGS = ['svg', 'g', 'line', 'circle', 'text', 'title', 'path'];

// Text from Jira is only ever added as text, never as HTML.
function el(tag, attributes = {}, ...children) {
  const svg = SVG_TAGS.includes(tag);
  const node = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children.filter((c) => c !== null && c !== false && c !== undefined));
  return node;
}

const percent = (x) => `${Math.round(100 * x)}%`;
const open = (key) => router.open(`/browse/${key}`);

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

const state = { areas: [], links: [], queue: [], selected: null, filter: 'waiting' };
const refs = {};

function visibleQueue() {
  let rows = state.queue;
  if (state.filter === 'waiting') rows = rows.filter((r) => WAITING.includes(r.state));
  if (state.filter === 'agents') rows = rows.filter((r) => r.agent);
  if (state.selected) rows = rows.filter((r) => r.areas.includes(state.selected));
  return rows;
}

function drawQueue() {
  const rows = visibleQueue();
  const shown = rows.slice(0, 12);
  const list = el('ul', { class: 'cards' });
  shown.forEach((r, i) => {
    const tags = el('div', { class: 'tags' },
      levelPill(r.level),
      el('span', { class: 'pill neutral' }, STATE_LABELS[r.state]),
      r.agent ? el('span', { class: 'pill neutral' }, 'Agent') : null,
      ...r.areas.map((area) => {
        const chip = el('button', { class: 'chip', type: 'button' }, area);
        chip.addEventListener('click', () => select(area));
        return chip;
      }));
    list.append(el('li', { class: 'card', style: `animation-delay:${Math.min(i, 8) * 30}ms` },
      el('div', { class: 'top' }, ticketLink(r.key)),
      el('p', {}, r.summary),
      r.reason ? el('p', { class: 'why' }, r.reason) : null,
      tags));
  });
  if (rows.length === 0) {
    list.append(el('li', { class: 'empty' },
      state.filter === 'waiting' && !state.selected ? 'Nothing is waiting for a person.' : 'No tickets match.'));
  } else if (rows.length > shown.length) {
    list.append(el('li', { class: 'empty' }, `${rows.length - shown.length} more. Open the review queue on the Vouch page to see all.`));
  }
  refs.list.replaceWith(list);
  refs.list = list;
  refs.count.textContent = `${rows.length} ticket${rows.length === 1 ? '' : 's'}`;
  refs.chips.forEach(([value, chip]) => chip.classList.toggle('on', state.filter === value));
}

function detail(area) {
  const marks = [area.sensitive && 'Sensitive: always reviewed', area.trusted && 'Has earned trust'].filter(Boolean);
  const list = (tickets) =>
    el('ul', {}, ...tickets.slice(0, 5).map((t) => el('li', {}, ticketLink(t.key), ` ${t.summary}`)));
  return el('div', { class: 'detail' },
    el('h2', { style: 'margin-top:14px' }, area.name),
    el('p', {}, `${NAMES[area.band]} risk (estimate ${percent(area.risk)}). ${area.tickets} recent tickets.`),
    marks.length ? el('p', { class: 'muted' }, marks.join('. ')) : null,
    el('h3', {}, `Past incidents (${area.incidents.length})`),
    area.incidents.length ? list(area.incidents) : el('p', { class: 'muted' }, 'None recorded.'));
}

function select(name) {
  state.selected = state.selected === name ? null : name;
  refs.nodes.forEach((node, key) => node.classList.toggle('selected', key === state.selected));
  refs.svg.classList.toggle('dim', Boolean(state.selected));
  const area = state.areas.find((a) => a.name === state.selected);
  refs.detail.replaceChildren(...(area ? [detail(area)] : []));
  refs.clear.hidden = !state.selected;
  refs.clear.textContent = state.selected ? `Showing ${state.selected}. Show all` : '';
  drawQueue();
}

function drawMap() {
  const places = layout(state.areas.map((a) => a.name), state.links, WIDTH, HEIGHT);
  const at = new Map(places.map((p) => [p.name, p]));
  const most = Math.max(1, ...state.areas.map((a) => a.tickets));
  const svg = el('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: 'group', 'aria-label': 'Areas by risk' });
  for (const [from, to] of state.links) {
    const a = at.get(from);
    const b = at.get(to);
    svg.append(el('line', { class: 'link', x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
  }
  refs.nodes = new Map();
  for (const area of state.areas) {
    const { x, y } = at.get(area.name);
    const r = 14 + 22 * Math.sqrt(area.tickets / most);
    const waiting = area.waiting.length;
    const node = el('g', { class: 'node', tabindex: '0', role: 'button', 'aria-label': `${area.name}, ${NAMES[area.band]} risk, ${waiting} waiting` },
      el('title', {}, `${area.name}: ${NAMES[area.band]} risk, ${area.tickets} tickets, ${waiting} waiting`),
      area.sensitive || area.trusted ? el('circle', { class: area.sensitive ? 'ring' : 'ring trusted', cx: x, cy: y, r: r + 5 }) : null,
      el('circle', { class: `dot band-${area.band}`, cx: x, cy: y, r }),
      el('text', { x, y: y + r + 18 }, area.name),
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

function balance(rows) {
  const count = (level) => rows.filter((r) => r.level === level).length;
  const parts = [['humans', 'Humans only'], ['review', 'Needs review'], ['cleared', 'Cleared']].map(([level, label]) => ({
    level, label, n: count(level), cls: LEVELS[level].cls,
  }));
  return el('section', { class: 'balance', 'aria-label': 'Open work by decision' },
    el('h2', {}, 'Where open work stands'),
    el('div', { class: 'bar', role: 'img', 'aria-label': parts.map((p) => `${p.n} ${p.label}`).join(', ') },
      ...parts.filter((p) => p.n > 0).map((p) => el('div', { class: `seg ${p.cls}`, style: `flex-grow:${p.n}`, title: `${p.label}: ${p.n}` }))),
    el('div', { class: 'keys' }, ...parts.map((p) => el('span', {}, `${p.label} `, el('b', {}, String(p.n))))));
}

function draw(data) {
  const app = document.getElementById('app');
  Object.assign(state, { areas: data.areas, links: data.links, queue: data.queue ?? [], selected: null, filter: 'waiting' });
  const rows = state.queue;
  if (state.areas.length === 0 && rows.length === 0) {
    app.replaceChildren(el('p', {}, 'No tickets yet. Add some work, or load sample data from the Vouch page under Apps.'));
    return;
  }

  const waiting = rows.filter((r) => WAITING.includes(r.state)).length;
  const stat = (label, value, hot) => el('div', { class: hot ? 'stat hot' : 'stat' }, el('strong', {}, String(value)), el('span', { class: 'muted' }, label));
  const incidents = new Set(state.areas.flatMap((a) => a.incidents.map((t) => t.key)));

  refs.count = el('span', { class: 'muted' });
  refs.list = el('ul', { class: 'cards' });
  refs.clear = el('button', { class: 'chip on', type: 'button', hidden: '' });
  refs.clear.addEventListener('click', () => select(state.selected));
  refs.chips = [['waiting', 'Waiting for a person'], ['agents', 'Agent work'], ['all', 'All open']].map(([value, label]) => {
    const chip = el('button', { class: 'chip', type: 'button' }, label);
    chip.addEventListener('click', () => {
      state.filter = value;
      drawQueue();
    });
    return [value, chip];
  });
  refs.detail = el('div');

  const mapPanel = state.areas.length
    ? el('section', { class: 'panel mapwrap' },
        el('header', {}, el('h2', {}, 'Risk map'), refs.clear),
        drawMap(),
        el('div', { class: 'legend' },
          el('span', {}, 'Risk:'),
          ...NAMES.map((name, i) => el('span', {}, el('span', { class: `swatch band-${i}` }), name)),
          el('span', {}, 'Bigger = more tickets'), el('span', {}, 'Solid ring: sensitive'), el('span', {}, 'Dashed ring: trusted'),
          el('span', {}, 'Yellow number: waiting'), state.links.length ? el('span', {}, 'Lines: same ticket') : null),
        refs.detail)
    : el('section', { class: 'panel' }, el('p', { class: 'empty' }, 'Add components or labels to tickets to see a risk map.'));

  const table = el('details', {},
    el('summary', {}, 'Show areas as a table'),
    el('table', {},
      el('tr', {}, ...['Area', 'Risk', 'Tickets', 'Waiting', 'Incidents'].map((h) => el('th', {}, h))),
      ...state.areas.map((a) => el('tr', {}, ...[a.name, `${NAMES[a.band]} (${percent(a.risk)})`, a.tickets, a.waiting.length, a.incidents.length].map((v) => el('td', {}, String(v)))))));

  app.replaceChildren(
    el('div', { class: 'head' }, el('h1', {}, 'Vouch'), el('span', { class: 'muted' }, 'Spend human review where it matters.')),
    data.sample ? el('p', { class: 'note' }, 'This includes made-up sample tickets. It is not evidence about your team.') : null,
    el('section', { class: 'stats' },
      stat('waiting for a person', waiting, waiting > 0),
      stat('approved', rows.filter((r) => r.state === 'approved').length),
      stat('cleared without review', rows.filter((r) => r.level === 'cleared').length),
      stat('assigned to agents', rows.filter((r) => r.agent).length),
      stat('past incidents', incidents.size)),
    balance(rows),
    el('div', { class: 'grid' },
      el('section', { class: 'panel' },
        el('header', {}, el('h2', {}, 'Needs a person'), refs.count, el('div', { class: 'chips' }, ...refs.chips.map(([, chip]) => chip))),
        refs.list),
      mapPanel),
    state.areas.length ? table : null);
  drawQueue();
}

view.theme.enable().catch(() => {});
invoke('getMap')
  .then(draw)
  .catch(() => {
    document.getElementById('app').replaceChildren(el('p', {}, 'Vouch could not load this project. Try refreshing.'));
  });
