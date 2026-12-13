import api, { route } from '@forge/api';
import { backtest } from '../engine/backtest';
import { decide } from '../engine/decide';
import { SAMPLE_LABEL, areasOf, incidentsFrom, linksFrom, type JiraIssue } from './history';

const FIELDS = 'components,labels,created,priority,issuelinks,project,summary,assignee';
const MAX_ISSUES = 500;

export const cleanKey = (key: unknown) => String(key ?? '').replace(/[^A-Za-z0-9_-]/g, '');

export async function getJson(path: ReturnType<typeof route>) {
  const response = await api.asUser().requestJira(path, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Jira request failed with status ${response.status}`);
  return response.json();
}

async function search(jql: string, token = ''): Promise<{ issues?: JiraIssue[]; nextPageToken?: string }> {
  return getJson(
    token
      ? route`/rest/api/3/search/jql?jql=${jql}&fields=${FIELDS}&maxResults=100&nextPageToken=${token}`
      : route`/rest/api/3/search/jql?jql=${jql}&fields=${FIELDS}&maxResults=100`,
  );
}

/** The decision for one ticket, using the rest of its project as history. */
export async function assessTicket(issueKey: unknown) {
  const key = cleanKey(issueKey);
  const current = await getJson(route`/rest/api/3/issue/${key}?fields=${FIELDS}`);
  const project = cleanKey(current.fields.project.key);

  const [recent, past] = await Promise.all([
    search(`project = "${project}" ORDER BY created DESC`),
    search(`project = "${project}" AND labels = incident ORDER BY created DESC`),
  ]);
  const others = (issues: JiraIssue[] = []) => issues.filter((i) => i.key !== current.key);
  const areas = areasOf(current);
  const decision = decide({ areas }, linksFrom(others(recent.issues)), incidentsFrom(others(past.issues)));

  return {
    ...decision,
    issueId: String(current.id),
    assigneeId: current.fields.assignee?.accountId as string | undefined,
    reviewed: {
      summary: String(current.fields.summary ?? ''),
      // The humans-only label is part of what was reviewed.
      areas,
      level: decision.level,
    },
  };
}

export async function backtestProject(projectKey: unknown) {
  const jql = `project = "${cleanKey(projectKey)}" ORDER BY created DESC`;
  const issues: JiraIssue[] = [];
  let token = '';
  do {
    const page = await search(jql, token);
    issues.push(...(page.issues ?? []));
    token = page.nextPageToken ?? '';
  } while (token && issues.length < MAX_ISSUES);

  const sample = issues.some((i) => i.fields.labels?.includes(SAMPLE_LABEL));
  return { ...backtest(issues), truncated: Boolean(token), sample };
}
