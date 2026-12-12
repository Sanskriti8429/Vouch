export type Edge = [string, string];

export interface Incident {
  nodeId: string;
  ageDays: number;
}

export interface Review {
  failed: boolean;
  /** Chance this ticket had of being reviewed: 1 if picked by risk, the audit rate if audited. */
  probability: number;
}

export interface Candidate {
  id: string;
  failureProbability: number;
  impact: number;
  reviewMinutes: number;
}

export interface Selection {
  id: string;
  reason: 'risk' | 'audit';
  probability: number;
}

/** Personalised PageRank that restarts at past incidents, favouring recent ones. */
export function incidentPageRank(
  edges: Edge[],
  incidents: Incident[],
  { damping = 0.85, halfLifeDays = 90, iterations = 100 } = {},
): Map<string, number> {
  const neighbours = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (!neighbours.has(a)) neighbours.set(a, new Set());
    neighbours.get(a)!.add(b);
  };
  for (const [a, b] of edges) {
    link(a, b);
    link(b, a);
  }
  for (const { nodeId } of incidents) {
    if (!neighbours.has(nodeId)) neighbours.set(nodeId, new Set());
  }

  const restart = new Map<string, number>();
  let total = 0;
  for (const { nodeId, ageDays } of incidents) {
    const weight = 0.5 ** (ageDays / halfLifeDays);
    restart.set(nodeId, (restart.get(nodeId) ?? 0) + weight);
    total += weight;
  }

  const nodes = [...neighbours.keys()];
  if (total === 0) return new Map(nodes.map((n) => [n, 0]));
  const seed = (n: string) => (restart.get(n) ?? 0) / total;

  let rank = new Map(nodes.map((n) => [n, seed(n)]));
  for (let i = 0; i < iterations; i++) {
    const next = new Map(nodes.map((n) => [n, (1 - damping) * seed(n)]));
    for (const node of nodes) {
      const out = neighbours.get(node)!;
      const share = damping * rank.get(node)!;
      if (out.size === 0) {
        // A node with no links sends its rank back to the incidents.
        for (const n of nodes) next.set(n, next.get(n)! + share * seed(n));
      } else {
        for (const n of out) next.set(n, next.get(n)! + share / out.size);
      }
    }
    rank = next;
  }
  return rank;
}

/**
 * Turns a PageRank score into a starting failure chance.
 * This is a heuristic, not a calibrated probability: review results correct it over time.
 */
export function priorFailure(score: number, nodeCount: number, floor = 0.05, ceiling = 0.6): number {
  const lift = score * nodeCount;
  return floor + (ceiling - floor) * (lift / (lift + 1));
}

/** Blends the graph estimate with the agent's review record, correcting for who got reviewed. */
export function updatedFailure(p0: number, reviews: Review[], k = 10): number {
  let weightSum = 0;
  let failedSum = 0;
  for (const { failed, probability } of reviews) {
    if (!(probability > 0 && probability <= 1)) {
      throw new RangeError('Review probability must be above 0 and at most 1');
    }
    weightSum += 1 / probability;
    if (failed) failedSum += 1 / probability;
  }
  const n = reviews.length;
  if (n === 0) return p0;
  return (k * p0 + n * (failedSum / weightSum)) / (k + n);
}

/**
 * Fills the review budget with the most expected loss avoided per minute,
 * then optionally audits a random
 * share of the rest (off by default). Audit time is on top of the budget.
 */
export function selectForReview(
  candidates: Candidate[],
  budgetMinutes: number,
  auditRate = 0,
  random: () => number = Math.random,
): Selection[] {
  if (candidates.some((c) => !(c.reviewMinutes > 0))) {
    throw new RangeError('Review minutes must be above 0');
  }
  const value = (c: Candidate) => (c.failureProbability * c.impact) / c.reviewMinutes;
  const ordered = [...candidates].sort((a, b) => value(b) - value(a));

  const selected: Selection[] = [];
  const rest: Candidate[] = [];
  let used = 0;
  for (const c of ordered) {
    if (used + c.reviewMinutes <= budgetMinutes) {
      used += c.reviewMinutes;
      selected.push({ id: c.id, reason: 'risk', probability: 1 });
    } else {
      rest.push(c);
    }
  }
  for (const c of rest) {
    if (random() < auditRate) {
      selected.push({ id: c.id, reason: 'audit', probability: auditRate });
    }
  }
  return selected;
}
