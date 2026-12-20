import { route } from '@forge/api';
import { CAUSED_LABEL, isIncident } from './history';
import { cleanMarks, pickCandidates } from '../engine/marks';
import { cleanKey, incidentJql, jiraRequest, search } from './client';

export async function listCandidates(projectKey: unknown) {
  const project = cleanKey(projectKey);
  const [recent, past] = await Promise.all([
    search(`project = "${project}" ORDER BY created DESC`),
    incidentJql(project).then((jql) => search(jql)),
  ]);
  const incidentKeys = new Set([...(past.issues ?? []), ...(recent.issues ?? []).filter(isIncident)].map((i) => i.key));
  return pickCandidates(recent.issues ?? [], incidentKeys);
}

/** Adds or removes the caused-incident label, as the signed-in person, only on the tickets they chose. */
export async function markProblems(projectKey: unknown, input: { add?: unknown; remove?: unknown }) {
  const project = cleanKey(projectKey);
  const { add, remove } = cleanMarks(project, input);
  const failed: string[] = [];
  let done = 0;
  for (const [keys, change] of [[add, 'add'], [remove, 'remove']] as const) {
    for (const key of keys) {
      const response = await jiraRequest(false, route`/rest/api/3/issue/${key}`, {
        method: 'PUT',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ update: { labels: [{ [change]: CAUSED_LABEL }] } }),
      });
      if (response.ok) done++;
      else failed.push(key);
    }
  }
  return { done, failed };
}
