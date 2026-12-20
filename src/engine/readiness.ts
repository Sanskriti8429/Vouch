/** Fewer problem tickets than this cannot tell one rule from another. */
export const MIN_TO_COMPARE = 5;
export const MIN_HISTORY = 10;

export interface Item {
  areas: string[];
  incident: boolean;
  /** The ticket's change led to a problem. */
  problem: boolean;
}

export interface Check {
  id: 'history' | 'areas' | 'problems';
  ok: boolean;
  title: string;
  /** What to do about it, when it is not ok. */
  fix: string;
}

export interface Readiness {
  tickets: number;
  withAreas: number;
  areaCount: number;
  incidents: number;
  problems: number;
  checks: Check[];
  ready: boolean;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Whether a project has what Vouch needs to measure itself, and what to do if it does not. */
export function readiness(items: Item[]): Readiness {
  const work = items.filter((i) => !i.incident);
  const tickets = work.length;
  const withAreas = work.filter((i) => i.areas.length > 0).length;
  const areaCount = new Set(work.flatMap((i) => i.areas)).size;
  const problems = work.filter((i) => i.problem).length;

  const checks: Check[] = [
    {
      id: 'history',
      ok: tickets >= MIN_HISTORY,
      title: `${plural(tickets, 'ticket')} to learn from`,
      fix: `Vouch needs at least ${MIN_HISTORY} tickets before a replay means anything. Pick a project with more history, or load sample data into an empty test project.`,
    },
    {
      id: 'areas',
      ok: tickets > 0 && withAreas / tickets >= 0.5 && areaCount >= 2,
      title: `${withAreas} of ${tickets} tickets have a component or label, across ${plural(areaCount, 'area')}`,
      fix: 'Vouch groups work by components and labels. Add a component to your tickets, or labels such as api, billing or login. At least half the tickets need one, spread over at least two areas.',
    },
    {
      id: 'problems',
      ok: problems >= MIN_TO_COMPARE,
      title: `${plural(problems, 'ticket')} known to have led to a problem`,
      fix: `Vouch needs at least ${MIN_TO_COMPARE} to compare rules. Tick the ones that did in the list below, or link tickets to the incident tickets they caused.`,
    },
  ];
  return {
    tickets,
    withAreas,
    areaCount,
    incidents: items.length - tickets,
    problems,
    checks,
    ready: checks.every((c) => c.ok),
  };
}
