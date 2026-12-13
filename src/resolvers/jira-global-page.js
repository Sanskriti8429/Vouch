import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { backtest } from '../engine/backtest';
import { SAMPLE_LABEL } from '../jira/history';
import { sampleHistory } from '../jira/sample';

const FIELDS = 'components,labels,created,priority,issuelinks';
const MAX_ISSUES = 500;
const BATCH = 8;
const cleanKey = (key) => String(key).replace(/[^A-Za-z0-9_]/g, '');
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
  const jql = `project = "${cleanKey(payload.projectKey)}" ORDER BY created DESC`;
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

  const sample = issues.some((i) => i.fields.labels?.includes(SAMPLE_LABEL));
  return { ...backtest(issues), truncated: Boolean(token), sample };
});

function createIssue(fields) {
  return api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
}

// Creates a few tickets per call, one at a time so their order is kept and no call runs too long.
resolver.define('addSample', async ({ payload }) => {
  const key = cleanKey(payload.projectKey);
  const offset = Number(payload.offset) || 0;

  if (offset === 0) {
    const jql = `project = "${key}" AND labels = ${SAMPLE_LABEL}`;
    const found = await getJson(route`/rest/api/3/search/jql?jql=${jql}&maxResults=1`);
    if (found.issues?.length) return { error: 'This project already has sample tickets.' };
  }

  const meta = await getJson(route`/rest/api/3/issue/createmeta/${key}/issuetypes`);
  const types = (meta.issueTypes ?? meta.values ?? []).filter((t) => !t.subtask);
  const type = types.find((t) => t.name === 'Task') ?? types[0];
  if (!type) return { error: 'No ticket type is available in this project.' };

  const all = sampleHistory();
  for (const ticket of all.slice(offset, offset + BATCH)) {
    const fields = {
      project: { key },
      issuetype: { id: type.id },
      summary: ticket.summary,
      labels: ticket.labels,
    };
    let response = await createIssue({ ...fields, priority: { name: ticket.priority } });
    // Some projects do not allow priority to be set.
    if (response.status === 400) response = await createIssue(fields);
    if (!response.ok) return { error: `Jira refused to create a ticket (status ${response.status}).` };
  }
  return { done: Math.min(offset + BATCH, all.length), total: all.length };
});

export const handler = resolver.getDefinitions();
