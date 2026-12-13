import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { backtest } from '../engine/backtest';

const FIELDS = 'components,labels,created,priority,issuelinks';
const MAX_ISSUES = 500;
const resolver = new Resolver();

async function getJson(path) {
  const response = await api.asUser().requestJira(path, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Jira request failed with status ${response.status}`);
  return response.json();
}

resolver.define('getProjects', async () => {
  const result = await getJson(route`/rest/api/3/project/search?maxResults=100&orderBy=name`);
  return result.values.map((p) => ({ label: p.name, value: p.key }));
});

resolver.define('getBacktest', async ({ payload }) => {
  const jql = `project = "${String(payload.projectKey).replace(/[^A-Za-z0-9_]/g, '')}" ORDER BY created DESC`;
  const issues = [];
  let token = '';
  do {
    const page = await getJson(
      token
        ? route`/rest/api/3/search/jql?jql=${jql}&fields=${FIELDS}&maxResults=100&nextPageToken=${token}`
        : route`/rest/api/3/search/jql?jql=${jql}&fields=${FIELDS}&maxResults=100`,
    );
    issues.push(...(page.issues ?? []));
    token = page.nextPageToken ?? '';
  } while (token && issues.length < MAX_ISSUES);

  return { ...backtest(issues), truncated: Boolean(token) };
});

export const handler = resolver.getDefinitions();
