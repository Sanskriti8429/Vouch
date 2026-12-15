import { invoke, router, view } from '@forge/bridge';
import { layout } from '../engine/layout';

const WIDTH = 760;
const HEIGHT = 460;
const NAMES = ['Very low', 'Low', 'Medium', 'High', 'Very high'];

// Text from Jira is only ever added as text, never as HTML.
function el(tag, attributes = {}, ...children) {
  const svg = ['svg', 'g', 'line', 'circle', 'text', 'title'].includes(tag);
  const node = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children.filter((c) => c !== null && c !== false));
  return node;
}

const percent = (x) => `${Math.round(100 * x)}%`;

const ticketList = (tickets) =>
  el('ul', {}, ...tickets.slice(0, 6).map((t) => {
    const link = el('a', { href: '#' }, t.key);
    link.addEventListener('click', (event) => {
      event.preventDefault();
      router.open(`/browse/${t.key}`);
    });
    return el('li', {}, link, ` ${t.summary}`);
  }));

function details(area) {
  const marks = [area.sensitive && 'Sensitive: always reviewed', area.trusted && 'Has earned trust'].filter(Boolean);
  return [
    el('h2', {}, area.name),
    el('p', {}, `${NAMES[area.band]} risk (estimate ${percent(area.risk)}). ${area.tickets} recent tickets.`),
    marks.length ? el('p', { class: 'muted' }, marks.join('. ')) : null,
    el('h2', {}, `Waiting for review (${area.waiting.length})`),
    area.waiting.length ? ticketList(area.waiting) : el('p', { class: 'muted' }, 'Nothing is waiting.'),
    el('h2', {}, `Past incidents (${area.incidents.length})`),
    area.incidents.length ? ticketList(area.incidents) : el('p', { class: 'muted' }, 'None recorded.'),
  ].filter(Boolean);
}

function draw({ areas, links, sample }) {
  const app = document.getElementById('app');
  if (areas.length === 0) {
    app.replaceChildren(el('p', {}, 'No components or labels yet, so there is nothing to map.'));
    return;
  }
  const side = el('aside', { class: 'side', 'aria-live': 'polite' });
  const places = layout(areas.map((a) => a.name), links, WIDTH, HEIGHT);
  const at = new Map(places.map((p) => [p.name, p]));
  const most = Math.max(1, ...areas.map((a) => a.tickets));
  const nodes = new Map();

  const select = (area) => {
    nodes.forEach((node, name) => node.classList.toggle('selected', name === area.name));
    side.replaceChildren(...details(area));
  };

  const svg = el('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: 'group', 'aria-label': 'Areas by risk' });
  for (const [from, to] of links) {
    const a = at.get(from);
    const b = at.get(to);
    svg.append(el('line', { class: 'link', x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
  }
  for (const area of areas) {
    const { x, y } = at.get(area.name);
    const r = 14 + 22 * Math.sqrt(area.tickets / most);
    const count = area.waiting.length;
    const node = el(
      'g',
      { class: 'node', tabindex: '0', role: 'button', 'aria-label': `${area.name}, ${NAMES[area.band]} risk, ${count} waiting` },
      el('title', {}, `${area.name}: ${NAMES[area.band]} risk, ${area.tickets} tickets, ${count} waiting`),
      area.sensitive || area.trusted
        ? el('circle', { class: area.sensitive ? 'ring' : 'ring trusted', cx: x, cy: y, r: r + 5 })
        : null,
      el('circle', { class: `dot band-${area.band}`, cx: x, cy: y, r }),
      el('text', { x, y: y + r + 18 }, area.name),
      count
        ? el('g', { class: 'badge' },
            el('circle', { cx: x + r * 0.75, cy: y - r * 0.75, r: 10 }),
            el('text', { x: x + r * 0.75, y: y - r * 0.75 + 4 }, String(count)))
        : null,
    );
    node.addEventListener('click', () => select(area));
    node.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        select(area);
      }
    });
    nodes.set(area.name, node);
    svg.append(node);
  }

  const tile = (label, value) => el('div', { class: 'tile' }, el('strong', {}, String(value)), label);
  const waiting = new Set(areas.flatMap((a) => a.waiting.map((t) => t.key)));
  const incidents = new Set(areas.flatMap((a) => a.incidents.map((t) => t.key)));
  const riskiest = [...areas].sort((a, b) => b.risk - a.risk || b.waiting.length - a.waiting.length)[0];

  app.replaceChildren(
    sample ? el('p', { class: 'note' }, 'This includes made-up sample tickets. It is not evidence about your team.') : el('span'),
    el('div', { class: 'tiles' },
      tile('tickets waiting for a person', waiting.size),
      tile('areas at high or very high risk', areas.filter((a) => a.band >= 3).length),
      tile('past incidents', incidents.size),
      tile('riskiest area', riskiest.name)),
    el('div', { class: 'layout' },
      el('section', { class: 'map' }, svg,
        el('div', { class: 'legend' },
          el('span', {}, 'Risk:'),
          ...NAMES.map((name, i) => el('span', {}, el('span', { class: `swatch band-${i}` }), name)),
          el('span', {}, 'Bigger means more tickets'),
          el('span', {}, 'Solid ring: sensitive'),
          el('span', {}, 'Dashed ring: trusted'),
          el('span', {}, 'Yellow number: waiting'),
          links.length ? el('span', {}, 'Lines: areas that appear on the same ticket') : null)),
      side),
    el('details', {},
      el('summary', {}, 'Show as a table'),
      el('table', {},
        el('tr', {}, ...['Area', 'Risk', 'Tickets', 'Waiting', 'Incidents'].map((h) => el('th', {}, h))),
        ...areas.map((a) =>
          el('tr', {}, ...[a.name, `${NAMES[a.band]} (${percent(a.risk)})`, a.tickets, a.waiting.length, a.incidents.length]
            .map((v) => el('td', {}, String(v))))))),
  );
  select(riskiest);
}

view.theme.enable().catch(() => {});
invoke('getMap')
  .then(draw)
  .catch(() => {
    document.getElementById('app').replaceChildren(el('p', {}, 'Vouch could not load this project. Try refreshing.'));
  });
