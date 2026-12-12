import { incidentPageRank, type Edge, type Incident } from './risk';

export type PriorMethod = 'graph' | 'count';

export interface PriorChoice {
  method: PriorMethod;
  /** Risk score per component from the chosen method. Scores add up to 1, or are all 0. */
  scores: Map<string, number>;
  /** Share of later incidents that fell in each method's top-ranked components. */
  hitRate: Record<PriorMethod, number> | null;
  reason: string;
}

/** Recency-weighted share of incidents on each component, ignoring links. */
export function incidentCount(nodes: string[], incidents: Incident[], halfLifeDays = 90): Map<string, number> {
  const scores = new Map(nodes.map((n) => [n, 0]));
  let total = 0;
  for (const { nodeId, ageDays } of incidents) {
    const weight = 0.5 ** (ageDays / halfLifeDays);
    scores.set(nodeId, (scores.get(nodeId) ?? 0) + weight);
    total += weight;
  }
  if (total > 0) for (const [n, w] of scores) scores.set(n, w / total);
  return scores;
}

/** Chance each component is in the top `size`, sharing places fairly between equal scores. */
function topShare(scores: Map<string, number>, size: number): Map<string, number> {
  const groups = new Map<number, string[]>();
  for (const [node, score] of scores) {
    const key = Number(score.toFixed(12));
    groups.set(key, [...(groups.get(key) ?? []), node]);
  }
  const share = new Map<string, number>();
  let left = size;
  for (const key of [...groups.keys()].sort((a, b) => b - a)) {
    const group = groups.get(key)!;
    const each = Math.min(1, left / group.length);
    for (const node of group) share.set(node, each);
    left = Math.max(0, left - group.length);
  }
  return share;
}

/**
 * Replays history: ranks components using only older incidents, then checks
 * which ranking better predicted the newer ones. The simpler count wins unless
 * the graph is clearly better.
 */
export function choosePrior(
  edges: Edge[],
  incidents: Incident[],
  { topFraction = 0.3, minTestIncidents = 10, margin = 0.05 } = {},
): PriorChoice {
  const nodes = [...new Set([...edges.flat(), ...incidents.map((i) => i.nodeId)])];
  const size = Math.max(1, Math.round(nodes.length * topFraction));

  const hits = { graph: 0, count: 0 };
  let tested = 0;
  const byAge = [...incidents].sort((a, b) => b.ageDays - a.ageDays); // oldest first
  const fold = Math.max(1, Math.floor(byAge.length / 5));
  // Start with the oldest 40% as history, then step forward through the rest.
  for (let start = Math.ceil(byAge.length * 0.4); start < byAge.length; start += fold) {
    const test = byAge.slice(start, start + fold);
    const cutoff = test[0].ageDays;
    const past = byAge
      .slice(0, start)
      .filter((i) => i.ageDays > cutoff)
      .map((i) => ({ nodeId: i.nodeId, ageDays: i.ageDays - cutoff }));
    if (past.length === 0) continue;

    const graphTop = topShare(incidentPageRank(edges, past), size);
    const countTop = topShare(incidentCount(nodes, past), size);
    for (const { nodeId } of test) {
      hits.graph += graphTop.get(nodeId) ?? 0;
      hits.count += countTop.get(nodeId) ?? 0;
      tested++;
    }
  }

  const enough = tested >= minTestIncidents;
  const hitRate = enough ? { graph: hits.graph / tested, count: hits.count / tested } : null;
  const method: PriorMethod = hitRate && hitRate.graph >= hitRate.count + margin ? 'graph' : 'count';
  const reason = !hitRate
    ? `Not enough history to compare (${tested} of ${minTestIncidents} incidents needed), so using incident counts.`
    : `Graph predicted ${Math.round(hitRate.graph * 100)}% of later incidents, counts ${Math.round(hitRate.count * 100)}%.`;

  const scores = method === 'graph' ? incidentPageRank(edges, incidents) : incidentCount(nodes, incidents);
  return { method, scores, hitRate, reason };
}
