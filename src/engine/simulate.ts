import {
  incidentPageRank, priorFailure, selectForReview, updatedFailure,
  type Candidate, type Edge, type Incident, type Review,
} from './risk';

export const METHODS = ['random', 'priority', 'noAudit', 'full'] as const;
export type Method = (typeof METHODS)[number];

export interface Options {
  seed: number;
  rounds?: number;
  ticketsPerRound?: number;
  /** Share of each round's total review minutes that the team can afford. */
  budgetShare?: number;
  auditRate?: number;
  /** When true, the safest area becomes the riskiest halfway through. */
  drift?: boolean;
  /** When true, docs work is low impact, very safe at first, then fails often from halfway. */
  blindSpot?: boolean;
}

export interface Result {
  /** Share of all failures (weighted by impact) that review caught. */
  caught: number;
  /** Share of docs failures in the second half that review caught. */
  docsLateCaught: number;
  /** Review minutes used, as a share of all ticket review minutes. */
  effort: number;
}

interface Ticket {
  id: string;
  area: number;
  impact: number;
  reviewMinutes: number;
  priority: number;
  failed: boolean;
}

/** Small seeded generator so every run can be repeated. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const AREAS = ['docs', 'ui', 'api', 'billing', 'auth'];

function buildWorld(o: Required<Options>) {
  const random = seededRandom(o.seed);
  const rates = AREAS.map(() => 0.02 + random() * 0.4);
  const safest = rates.indexOf(Math.min(...rates));

  // Past incidents are more common where the true failure rate is higher.
  const incidents: Incident[] = [];
  AREAS.forEach((area, i) => {
    for (let n = 0; n < 10; n++) {
      if (random() < rates[i]) incidents.push({ nodeId: area, ageDays: random() * 180 });
    }
  });
  const edges: Edge[] = AREAS.slice(1).map((area, i) => [AREAS[i], area]);
  // A blind spot has no incident history, because nothing has gone wrong there yet.
  const known = o.blindSpot ? incidents.filter((i) => i.nodeId !== AREAS[0]) : incidents;
  const rank = incidentPageRank(edges, known);
  const priors = AREAS.map((area) => priorFailure(rank.get(area)!, rank.size));

  const rounds: Ticket[][] = [];
  for (let r = 0; r < o.rounds; r++) {
    const tickets: Ticket[] = [];
    for (let t = 0; t < o.ticketsPerRound; t++) {
      const area = Math.floor(random() * AREAS.length);
      const late = r >= o.rounds / 2;
      const spot = o.blindSpot && area === 0;
      const impact = 1 + Math.floor(random() * (spot ? 2 : 10));
      let rate = rates[area];
      if (o.drift && late && area === safest) rate = 0.6;
      if (spot) rate = late ? 0.6 : 0.02;
      tickets.push({
        id: `${r}-${t}`,
        area,
        impact,
        reviewMinutes: 10 + Math.floor(random() * 30),
        // Priority labels follow impact loosely and ignore how likely failure is.
        priority: impact + random() * 6,
        failed: random() < rate,
      });
    }
    rounds.push(tickets);
  }
  return { priors, rounds };
}

export function simulate(method: Method, options: Options): Result {
  const o: Required<Options> = {
    rounds: 20, ticketsPerRound: 30, budgetShare: 0.3, auditRate: 0.05, drift: false, blindSpot: false, ...options,
  };
  const { priors, rounds } = buildWorld(o);
  const random = seededRandom(o.seed + 1_000_003);
  const history: Review[][] = AREAS.map(() => []);
  let caught = 0, failures = 0, used = 0, available = 0;
  let docsCaught = 0, docsFailures = 0;

  for (const [round, tickets] of rounds.entries()) {
    const total = tickets.reduce((sum, t) => sum + t.reviewMinutes, 0);
    const budget = total * o.budgetShare;
    let reviewed: Map<string, number>; // ticket id -> chance it had of being reviewed

    if (method === 'random' || method === 'priority') {
      const key = new Map(tickets.map((t) => [t.id, method === 'random' ? random() : t.priority]));
      reviewed = new Map();
      let spent = 0;
      for (const t of [...tickets].sort((a, b) => key.get(b.id)! - key.get(a.id)!)) {
        if (spent + t.reviewMinutes <= budget) {
          spent += t.reviewMinutes;
          reviewed.set(t.id, 1);
        }
      }
    } else {
      const estimate = AREAS.map((_, i) => updatedFailure(priors[i], history[i]));
      const candidates: Candidate[] = tickets.map((t) => ({
        id: t.id,
        failureProbability: estimate[t.area],
        impact: t.impact,
        reviewMinutes: t.reviewMinutes,
      }));
      const rate = method === 'full' ? o.auditRate : 0;
      // Hold back the expected audit time so every method spends about the same.
      const riskBudget = Math.max(0, (budget - rate * total) / (1 - rate));
      reviewed = new Map(
        selectForReview(candidates, riskBudget, rate, random).map((s) => [s.id, s.probability]),
      );
    }

    for (const t of tickets) {
      available += t.reviewMinutes;
      if (t.failed) failures += t.impact;
      const probability = reviewed.get(t.id);
      if (t.failed && t.area === 0 && round >= o.rounds / 2) {
        docsFailures++;
        if (probability !== undefined) docsCaught++;
      }
      if (probability === undefined) continue;
      used += t.reviewMinutes;
      if (t.failed) caught += t.impact;
      history[t.area].push({ failed: t.failed, probability });
    }
  }
  return {
    caught: failures ? caught / failures : 0,
    docsLateCaught: docsFailures ? docsCaught / docsFailures : 0,
    effort: used / available,
  };
}
