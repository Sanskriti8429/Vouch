import type { ReviewRecord } from './learning';

export interface PastTicket {
  key: string;
  summary: string;
  areas: string[];
  created: number;
}

export interface Brief {
  /** Incidents in the areas this ticket touches, newest first. */
  incidents: PastTicket[];
  /** Earlier changes in these areas that led to a problem. */
  causes: PastTicket[];
  /** Why reviewers sent back earlier work in these areas. */
  sentBack: { note: string; areas: string[] }[];
}

const MAX = 3;

/** Picks what is worth knowing before working on, or reviewing, a ticket in these areas. */
export function buildBrief(
  areas: string[],
  selfKey: string,
  incidents: PastTicket[],
  causes: PastTicket[],
  reviews: ReviewRecord[],
): Brief {
  const shared = (other: string[]) => other.filter((a) => a !== 'humans-only' && areas.includes(a));
  const relevant = (tickets: PastTicket[]) =>
    tickets
      .map((t) => ({ ...t, areas: shared(t.areas) }))
      .filter((t) => t.key !== selfKey && t.areas.length > 0)
      .sort((a, b) => b.created - a.created)
      .slice(0, MAX);

  const notes = new Map<string, { note: string; areas: string[] }>();
  for (const review of [...reviews].sort((a, b) => b.at.localeCompare(a.at))) {
    const common = shared(review.areas);
    if (review.note && common.length > 0 && !notes.has(review.note)) {
      notes.set(review.note, { note: review.note, areas: common });
    }
  }

  return { incidents: relevant(incidents), causes: relevant(causes), sentBack: [...notes.values()].slice(0, MAX) };
}
