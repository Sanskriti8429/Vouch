import { choosePrior, type PriorChoice } from './choosePrior';
import { priorFailure, type Edge, type Incident } from './risk';

export interface Ticket {
  /** Components and labels: the areas this ticket touches. */
  areas: string[];
}

export interface Decision {
  level: 'cleared' | 'review' | 'humans';
  reasons: string[];
}

const SENSITIVE = /\b(auth|authentication|authorization|login|payments?|billing|security)\b/i;

/** Decides how much human attention a ticket needs, and says why. */
export function decide(ticket: Ticket, edges: Edge[], incidents: Incident[], threshold = 0.2): Decision {
  return applyRules(ticket, choosePrior(edges, incidents), incidents, threshold);
}

/** The rules on their own, so a prior can be reused across many tickets. */
export function applyRules(ticket: Ticket, prior: PriorChoice, incidents: Incident[], threshold = 0.2): Decision {
  const areas = ticket.areas.filter((a) => a !== 'humans-only');
  if (ticket.areas.includes('humans-only')) {
    return { level: 'humans', reasons: ['Labelled humans-only.'] };
  }
  if (areas.length === 0) {
    return { level: 'review', reasons: ['No component or label, so there is nothing to judge the risk by.'] };
  }

  const reasons: string[] = [];
  const sensitive = areas.filter((a) => SENSITIVE.test(a));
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
  if (sensitive.length > 0 || highest >= threshold) return { level: 'review', reasons };

  reasons.push(
    incidents.length === 0
      ? 'No incidents are recorded in this project yet, so this rests on basic rules only.'
      : 'No sensitive area or strong incident link found.',
  );
  return { level: 'cleared', reasons };
}
