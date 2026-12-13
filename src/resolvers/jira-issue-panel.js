import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { decide } from '../engine/decide';
import { areasOf, incidentsFrom, linksFrom } from '../jira/history';

const FIELDS = 'components,labels,created';
const resolver = new Resolver();

async function getJson(path) {
  const response = await api.asUser().requestJira(path, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Jira request failed with status ${response.status}`);
  return response.json();
}

async function search(jql) {
  const result = await getJson(route`/rest/api/3/search/jql?jql=${jql}&fields=${FIELDS}&maxResults=100`);
  return result.issues ?? [];
}

resolver.define('getDecision', async ({ context }) => {
  const { issue, project } = context.extension;
  const current = await getJson(route`/rest/api/3/issue/${issue.key}?fields=${FIELDS}`);

  const [recent, past] = await Promise.all([
    search(`project = "${project.key}" ORDER BY created DESC`),
    search(`project = "${project.key}" AND labels = incident ORDER BY created DESC`),
  ]);
  const others = (issues) => issues.filter((i) => i.key !== issue.key);

  return decide({ areas: areasOf(current) }, linksFrom(others(recent)), incidentsFrom(others(past)));
});

export const handler = resolver.getDefinitions();
