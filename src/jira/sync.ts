import { route } from '@forge/api';
import { PROPERTY_KEY, buildProperty, sameProperty, shouldSync, type DecisionProperty } from '../engine/decisionProperty';
import { saveDecision } from './decision';
import { ticketStatus } from './approvals';
import { asApp, cleanKey, getJson } from './client';
import { isIncident } from './history';

/** Works out a ticket's decision and saves it if it changed. */
export async function syncIssue(issueKey: unknown) {
  const key = cleanKey(issueKey);
  if (!key) return { skipped: 'no key' };
  return asApp(async () => {
    const issue = await getJson(route`/rest/api/3/issue/${key}?fields=labels,issuetype`);
    // Incidents are history, not work waiting for review.
    if (isIncident(issue)) return { skipped: 'incident' };
    const status = await ticketStatus(key);
    const next = buildProperty({ level: status.level, state: status.state, agent: status.agent, reasons: status.reasons, areas: status.areas });
    const current: DecisionProperty | undefined = await getJson(route`/rest/api/3/issue/${key}/properties/${PROPERTY_KEY}`)
      .then((p) => p.value)
      .catch(() => undefined);
    if (sameProperty(current, next)) return { skipped: 'unchanged' };
    return { saved: await saveDecision(key, { level: status.level, state: status.state, agent: status.agent, reasons: status.reasons, areas: status.areas }) };
  });
}

/** Runs when a ticket is created or edited. It never throws, so it cannot disturb the edit. */
export async function syncFromEvent(event: Parameters<typeof shouldSync>[0] & { issue?: { key?: string } }) {
  if (!shouldSync(event)) return;
  try {
    await syncIssue(event?.issue?.key);
  } catch (error) {
    console.error('Vouch could not sync a ticket', error);
  }
}
