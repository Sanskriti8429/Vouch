// Does spreading incident risk over links beat simply counting each component's incidents?
import { incidentPageRank, type Edge, type Incident } from '../src/engine/risk';
import { seededRandom } from '../src/engine/simulate';

const SEEDS = 1000;
const GROUPS = 8;
const SIZE = 5;

function run(seed: number, related: boolean, history: number) {
  const random = seededRandom(seed);
  const nodes: string[] = [];
  const rates: number[] = [];
  const edges: Edge[] = [];
  for (let g = 0; g < GROUPS; g++) {
    const shared = random() ** 2 * 0.5;
    for (let i = 0; i < SIZE; i++) {
      const id = `${g}-${i}`;
      nodes.push(id);
      // Related: linked components have similar risk. Unrelated: links say nothing about risk.
      rates.push(related ? shared + random() * 0.1 : random() ** 2 * 0.6);
      for (let j = 0; j < i; j++) edges.push([`${g}-${j}`, id]);
    }
  }
  const incidents: Incident[] = [];
  nodes.forEach((nodeId, i) => {
    for (let n = 0; n < history; n++) {
      if (random() < rates[i]) incidents.push({ nodeId, ageDays: random() * 180 });
    }
  });

  const rank = incidentPageRank(edges, incidents);
  const count = new Map<string, number>();
  for (const { nodeId } of incidents) count.set(nodeId, (count.get(nodeId) ?? 0) + 1);

  // Share of all true risk found in the 30% of components each method ranks highest.
  const found = (score: (id: string) => number) => {
    const tie = new Map(nodes.map((n) => [n, random()]));
    const top = nodes
      .map((id, i) => ({ id, i }))
      .sort((a, b) => score(b.id) - score(a.id) || tie.get(a.id)! - tie.get(b.id)!)
      .slice(0, Math.round(nodes.length * 0.3));
    return top.reduce((s, t) => s + rates[t.i], 0) / rates.reduce((a, b) => a + b, 0);
  };
  return { graph: found((id) => rank.get(id) ?? 0), count: found((id) => count.get(id) ?? 0) };
}

for (const related of [true, false]) {
  console.log(related ? '\nLinked components share risk' : '\nLinks are unrelated to risk');
  for (const history of [1, 3, 10]) {
    const runs = Array.from({ length: SEEDS }, (_, seed) => run(seed, related, history));
    const pct = (k: 'graph' | 'count') =>
      ((100 * runs.reduce((s, r) => s + r[k], 0)) / SEEDS).toFixed(1);
    console.log(`  history ${String(history).padEnd(3)} graph ${pct('graph')}%   count ${pct('count')}%`);
  }
}
