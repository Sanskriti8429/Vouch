import type { PriorChoice } from './choosePrior';
import { priorFailure, type Edge } from './risk';
import { isSensitive, type Rules } from './rules';
import type { PastTicket } from './brief';

export interface OpenTicket {
  key: string;
  summary: string;
  areas: string[];
  waiting: boolean;
}

export interface MapArea {
  name: string;
  tickets: number;
  risk: number;
  /** 0 (lowest) to 4 (highest), for colouring. */
  band: number;
  sensitive: boolean;
  trusted: boolean;
  waiting: OpenTicket[];
  incidents: PastTicket[];
}

export interface RiskMap {
  areas: MapArea[];
  links: Edge[];
}

export const BANDS = [0.12, 0.25, 0.4, 0.5];
const MAX_AREAS = 30;

export function buildMap(
  history: PastTicket[],
  incidents: PastTicket[],
  open: OpenTicket[],
  edges: Edge[],
  prior: PriorChoice,
  rules: Rules,
): RiskMap {
  const counts = new Map<string, number>();
  for (const ticket of [...history, ...incidents, ...open]) {
    for (const area of ticket.areas) {
      if (area !== 'humans-only') counts.set(area, (counts.get(area) ?? 0) + 0);
    }
  }
  for (const ticket of history) {
    for (const area of ticket.areas) if (counts.has(area)) counts.set(area, counts.get(area)! + 1);
  }

  const trusted = new Set([...(rules.trusted ?? []), ...(rules.agentTrusted ?? [])].map((t) => t.area));
  const areas = [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_AREAS)
    .map(([name, tickets]): MapArea => {
      const risk = priorFailure(prior.scores.get(name) ?? 0, prior.scores.size);
      return {
        name,
        tickets,
        risk,
        band: BANDS.filter((limit) => risk >= limit).length,
        sensitive: isSensitive(name, rules),
        trusted: trusted.has(name),
        waiting: open.filter((t) => t.waiting && t.areas.includes(name)),
        incidents: incidents.filter((i) => i.areas.includes(name)).sort((a, b) => b.created - a.created),
      };
    });

  const shown = new Set(areas.map((a) => a.name));
  return { areas, links: edges.filter(([a, b]) => shown.has(a) && shown.has(b)) };
}
