import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { backtestProject, cleanKey } from '../jira/assess';
import { SAMPLE_LABEL } from '../jira/history';
import { sampleHistory } from '../jira/sample';

const BATCH = 8;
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

resolver.define('getBacktest', ({ payload }) => backtestProject(payload.projectKey));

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
