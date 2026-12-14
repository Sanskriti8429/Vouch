import { isSensitive, type Rules } from './rules';

export interface ReviewRecord {
  issueId: string;
  areas: string[];
  agent: boolean;
  outcome: 'approved' | 'changes';
  at: string;
  sample?: boolean;
  /** Why the work was sent back. Shown to whoever works in the same areas next. */
  note?: string;
}

export interface AreaRecord {
  area: string;
  agent: boolean;
  reviewed: number;
  sentBack: number;
}

export interface Suggestion extends AreaRecord {
  action: 'trust' | 'untrust' | 'sensitive';
}

const Z = 1.645;
/** Trust needs the send-back rate to be plausibly below this. */
export const TRUST_LIMIT = 0.2;
/** Marking an area sensitive needs the send-back rate to be plausibly above this. */
export const CONCERN_LIMIT = 0.15;

/**
 * Wilson score interval: the range the true send-back rate could plausibly be in.
 * A few clean reviews leave a wide range, so they are not enough to earn trust.
 */
export function wilson(sentBack: number, reviewed: number): { low: number; high: number } {
  if (reviewed === 0) return { low: 0, high: 1 };
  const rate = sentBack / reviewed;
  const spread = (Z * Z) / reviewed;
  const centre = rate + spread / 2;
  const margin = Z * Math.sqrt((rate * (1 - rate)) / reviewed + spread / (4 * reviewed));
  return { low: Math.max(0, (centre - margin) / (1 + spread)), high: Math.min(1, (centre + margin) / (1 + spread)) };
}

/** One count per ticket and area. A ticket that was ever sent back counts as sent back. */
export function areaRecords(records: ReviewRecord[]): AreaRecord[] {
  const tickets = new Map<string, { areas: Set<string>; agent: boolean; sentBack: boolean }>();
  for (const record of records) {
    const id = `${record.agent}:${record.issueId}`;
    const ticket = tickets.get(id) ?? { areas: new Set<string>(), agent: record.agent, sentBack: false };
    record.areas.forEach((a) => ticket.areas.add(a));
    ticket.sentBack ||= record.outcome === 'changes';
    tickets.set(id, ticket);
  }

  const totals = new Map<string, AreaRecord>();
  for (const ticket of tickets.values()) {
    for (const area of ticket.areas) {
      if (area === 'humans-only') continue;
      const id = JSON.stringify([area, ticket.agent]);
      const total = totals.get(id) ?? { area, agent: ticket.agent, reviewed: 0, sentBack: 0 };
      total.reviewed++;
      if (ticket.sentBack) total.sentBack++;
      totals.set(id, total);
    }
  }
  return [...totals.values()].sort((a, b) => b.reviewed - a.reviewed || a.area.localeCompare(b.area));
}

/** Rule changes the review record supports. A person decides whether to apply them. */
export function suggestions(records: ReviewRecord[], rules: Rules): Suggestion[] {
  return areaRecords(records).flatMap((record): Suggestion[] => {
    if (isSensitive(record.area, rules)) return [];
    const trust = (record.agent ? rules.agentTrusted : rules.trusted) ?? [];
    const trusted = trust.some((t) => t.area === record.area);
    const { low, high } = wilson(record.sentBack, record.reviewed);
    if (record.sentBack >= 3 && low >= CONCERN_LIMIT) return [{ ...record, action: 'sensitive' }];
    if (trusted && record.sentBack >= 2 && high > TRUST_LIMIT) return [{ ...record, action: 'untrust' }];
    if (!trusted && high <= TRUST_LIMIT) return [{ ...record, action: 'trust' }];
    return [];
  });
}
