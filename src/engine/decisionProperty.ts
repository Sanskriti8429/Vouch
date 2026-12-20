/** The issue property Vouch keeps on each ticket, so Jira can search and report on its decisions. */
export const PROPERTY_KEY = 'vouch';

export interface DecisionProperty {
  /** cleared, review or humans. */
  level: string;
  /** waiting, approved, changes, outdated or not-needed. */
  review: string;
  agent: boolean;
  reason: string;
  areas: string[];
}

export function buildProperty(decision: {
  level: string;
  state: string;
  agent?: boolean;
  reasons?: string[];
  areas?: string[];
}): DecisionProperty {
  return {
    level: decision.level,
    review: decision.state,
    agent: Boolean(decision.agent),
    reason: (decision.reasons?.[0] ?? '').slice(0, 200),
    areas: (decision.areas ?? []).slice(0, 20),
  };
}

export const sameProperty = (a: DecisionProperty | undefined, b: DecisionProperty) =>
  Boolean(a) && JSON.stringify([a!.level, a!.review, a!.agent, a!.reason, a!.areas]) === JSON.stringify([b.level, b.review, b.agent, b.reason, b.areas]);

/** Changes that can alter a decision. Anything else, including Vouch's own property, is ignored so nothing loops. */
const WATCHED = ['summary', 'labels', 'component', 'assignee'];

export function shouldSync(event: { eventType?: string; changelog?: { items?: { field?: string }[] } } | undefined): boolean {
  if (event?.eventType === 'avi:jira:created:issue') return true;
  const items = event?.changelog?.items;
  if (!Array.isArray(items)) return true;
  return items.some((item) => WATCHED.includes(String(item.field ?? '').toLowerCase()));
}
