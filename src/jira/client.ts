import { AsyncLocalStorage } from 'node:async_hooks';
import api, { route } from '@forge/api';
import { retryDelayMs } from '../engine/retry';
import { isIncidentType, type JiraIssue } from './history';

export const FIELDS = 'components,labels,created,priority,issuelinks,project,summary,assignee,issuetype,description,status';

export const cleanKey = (key: unknown) => String(key ?? '').replace(/[^A-Za-z0-9_-]/g, '');

const appAccess = new AsyncLocalStorage<boolean>();

/** Workflow rules run for Jira rather than for a signed-in page, so they read as the app. */
export const asApp = <T>(work: () => Promise<T>) => appAccess.run(true, work);

/** Overridable so tests need not wait. */
export const timing = { sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)) };

/** Sends a request to Jira, trying again a couple of times when Jira is busy or briefly unavailable. */
export async function jiraRequest(asAppUser: boolean, path: ReturnType<typeof route>, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  for (let attempt = 0; ; attempt++) {
    const actor = asAppUser ? api.asApp() : api.asUser();
    const response = await actor.requestJira(path, init);
    const wait = response.ok ? null : retryDelayMs(response.status, response.headers?.get?.('retry-after'), attempt);
    if (wait === null) return response;
    await timing.sleep(wait);
  }
}

export async function getJson(path: ReturnType<typeof route>) {
  const response = await jiraRequest(Boolean(appAccess.getStore()), path, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Jira request failed with status ${response.status}`);
  return response.json();
}

export async function search(jql: string, token = ''): Promise<{ issues?: JiraIssue[]; nextPageToken?: string }> {
  return getJson(
    token
      ? route`/rest/api/3/search/jql?jql=${jql}&fields=${FIELDS}&maxResults=100&nextPageToken=${token}`
      : route`/rest/api/3/search/jql?jql=${jql}&fields=${FIELDS}&maxResults=100`,
  );
}

/** Reads several pages, up to a limit. `truncated` says there was more. */
export async function searchAll(jql: string, max: number): Promise<{ issues: JiraIssue[]; truncated: boolean }> {
  const issues: JiraIssue[] = [];
  let token = '';
  do {
    const page = await search(jql, token);
    issues.push(...(page.issues ?? []));
    token = page.nextPageToken ?? '';
  } while (token && issues.length < max);
  return { issues, truncated: Boolean(token) };
}

/** A query for a project's incidents. Naming a work type the project lacks would make Jira reject it. */
export async function incidentJql(project: string): Promise<string> {
  // If the work types cannot be read, the incident label still works.
  const data = await getJson(route`/rest/api/3/project/${project}`).catch(() => ({}));
  const names = ((data.issueTypes ?? []) as { id: string; name: string }[])
    .filter((t) => isIncidentType(t.name))
    .map((t) => t.id);
  const byType = names.length ? ` OR issuetype in (${names.join(', ')})` : '';
  return `project = "${project}" AND (labels = incident${byType}) ORDER BY created DESC`;
}
