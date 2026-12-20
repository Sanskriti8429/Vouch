import { route } from '@forge/api';
import { jiraRequest } from './client';
import { PROPERTY_KEY, buildProperty } from '../engine/decisionProperty';
import { chunks } from '../engine/lifecycle';

export interface DecisionRow {
  key: string;
  level: string;
  state: string;
  agent: boolean;
  reason: string;
  areas: string[];
}

/** Saves many decisions a few at a time. Returns how many Jira refused. */
export async function saveRows(rows: DecisionRow[]): Promise<number> {
  let failed = 0;
  for (const group of chunks(rows, 10)) {
    const saved = await Promise.all(
      group.map((r) => saveDecision(r.key, { level: r.level, state: r.state, agent: r.agent, reasons: [r.reason], areas: r.areas })),
    );
    failed += saved.filter((ok) => !ok).length;
  }
  return failed;
}

/** Saves a decision on the ticket as an issue property, as the app, so it does not depend on who is looking. */
export async function saveDecision(
  issueKey: string,
  decision: { level: string; state: string; agent?: boolean; reasons?: string[]; areas?: string[] },
): Promise<boolean> {
  try {
    const response = await jiraRequest(true, route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY_KEY}`, {
      method: 'PUT',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(buildProperty(decision)),
    });
    return response.ok;
  } catch (error) {
    console.error('Vouch could not save a decision', error);
    return false;
  }
}
