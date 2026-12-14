import api, { route } from '@forge/api';
import { isIncidentType, type JiraIssue } from './history';

export const FIELDS = 'components,labels,created,priority,issuelinks,project,summary,assignee,issuetype';

export const cleanKey = (key: unknown) => String(key ?? '').replace(/[^A-Za-z0-9_-]/g, '');

export async function getJson(path: ReturnType<typeof route>) {
  const response = await api.asUser().requestJira(path, { headers: { Accept: 'application/json' } });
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

/** A query for a project's incidents. Naming a work type the project lacks would make Jira reject it. */
export async function incidentJql(project: string): Promise<string> {
  const data = await getJson(route`/rest/api/3/project/${project}`);
  const names = ((data.issueTypes ?? []) as { id: string; name: string }[])
    .filter((t) => isIncidentType(t.name))
    .map((t) => t.id);
  const byType = names.length ? ` OR issuetype in (${names.join(', ')})` : '';
  return `project = "${project}" AND (labels = incident${byType}) ORDER BY created DESC`;
}
