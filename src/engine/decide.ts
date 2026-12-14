import { choosePrior, type PriorChoice } from './choosePrior';
import { priorFailure, type Edge, type Incident } from './risk';
import { AGENT_THRESHOLD, DEFAULT_RULES, isSensitive, type Rules } from './rules';

export interface Ticket {
  /** Components and labels: the areas this ticket touches. */
  areas: string[];
  /** True when the assignee is an AI agent or app. */
  agent?: boolean;
  /** Used to pick which trusted tickets get a spot check. */
  key?: string;
}

export interface Decision {
  level: 'cleared' | 'review' | 'humans';
  reasons: string[];
}

/** A steady one in ten of tickets, so the same ticket always gets the same answer. */
export function isSpotCheck(key = ''): boolean {
  let hash = 2166136261;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return key !== '' && (hash >>> 0) % 10 === 0;
}

/** True when every area has earned trust and none has had an incident since. */
function isTrusted(areas: string[], ticket: Ticket, incidents: Incident[], rules: Rules): boolean {
  const trust = (ticket.agent ? rules.agentTrusted : rules.trusted) ?? [];
  return areas.every((area) => {
    const entry = trust.find((t) => t.area === area);
    if (!entry) return false;
    const trustAgeDays = (Date.now() - Date.parse(entry.since)) / 86_400_000;
    return !incidents.some((i) => i.nodeId === area && i.ageDays < trustAgeDays);
  });
}

/** Decides how much human attention a ticket needs, and says why. */
export function decide(ticket: Ticket, edges: Edge[], incidents: Incident[], rules: Rules = DEFAULT_RULES): Decision {
  return applyRules(ticket, choosePrior(edges, incidents), incidents, rules);
}

/** The rules on their own, so a prior can be reused across many tickets. */
export function applyRules(
  ticket: Ticket,
  prior: PriorChoice,
  incidents: Incident[],
  rules: Rules = DEFAULT_RULES,
): Decision {
  const areas = ticket.areas.filter((a) => a !== 'humans-only');
  if (ticket.areas.includes('humans-only')) {
    return { level: 'humans', reasons: ['Labelled humans-only.'] };
  }
  if (areas.length === 0) {
    return { level: 'review', reasons: ['No component or label, so there is nothing to judge the risk by.'] };
  }

  const reasons: string[] = [];
  const sensitive = areas.filter((a) => isSensitive(a, rules));
  // Work done by an agent is judged at the strictest level.
  const threshold = ticket.agent ? Math.min(rules.threshold, AGENT_THRESHOLD) : rules.threshold;
  if (ticket.agent) reasons.push('Assigned to an agent, so the strict level applies.');
  if (sensitive.length > 0) reasons.push(`Touches a sensitive area: ${sensitive.join(', ')}.`);

  let highest = 0;
  for (const area of areas) {
    const chance = priorFailure(prior.scores.get(area) ?? 0, prior.scores.size);
    highest = Math.max(highest, chance);
    const count = incidents.filter((i) => i.nodeId === area).length;
    if (count > 0) reasons.push(`${area} has ${count} past incident${count === 1 ? '' : 's'}.`);
    else if (chance >= threshold) reasons.push(`${area} is often worked on together with areas that had incidents.`);
  }

  const sensitiveWithHistory = sensitive.some((a) => incidents.some((i) => i.nodeId === a));
  if (sensitiveWithHistory) return { level: 'humans', reasons };
  if (sensitive.length === 0 && isTrusted(areas, ticket, incidents, rules)) {
    if (isSpotCheck(ticket.key)) {
      reasons.push('Spot check: one in ten tickets in trusted areas is still reviewed.');
      return { level: 'review', reasons };
    }
    reasons.push(`Earned trust through reviews${ticket.agent ? ' of agent work' : ''}: ${areas.join(', ')}.`);
    return { level: 'cleared', reasons };
  }
  if (sensitive.length > 0 || highest >= threshold) return { level: 'review', reasons };

  reasons.push(
    incidents.length === 0
      ? 'No incidents are recorded in this project yet, so this rests on basic rules only.'
      : 'No sensitive area or strong incident link found.',
  );
  return { level: 'cleared', reasons };
}
