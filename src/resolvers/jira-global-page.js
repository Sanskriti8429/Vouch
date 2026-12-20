import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { areaRecords, suggestions } from '../engine/learning';
import { backtestProject } from '../jira/assess';
import { cleanKey, getJson } from '../jira/client';
import { SAMPLE_LABEL } from '../jira/history';
import { overview } from '../jira/overview';
import { listCandidates, markProblems } from '../jira/problems';
import { saveDecision } from '../jira/decision';
import { riskMap } from '../jira/riskmap';
import { addSampleReviews, loadReviews } from '../jira/reviews';
import { canEditRules, loadRules, saveRules } from '../jira/rulesStore';
import { sampleHistory } from '../jira/sample';

const BATCH = 8;
const SYNC_BATCH = 50;
const SYNC_PARALLEL = 10;
const resolver = new Resolver();

resolver.define('getProjects', async () => {
  const result = await getJson(route`/rest/api/3/project/search?maxResults=100&orderBy=name`);
  return result.values.map((p) => ({ label: p.name, value: p.key }));
});

resolver.define('getOverview', ({ payload }) => overview(payload.projectKey));

resolver.define('getRules', async ({ payload }) => ({
  rules: await loadRules(payload.projectKey),
  canEdit: await canEditRules(payload.projectKey),
}));

resolver.define('saveRules', ({ payload }) => saveRules(payload.projectKey, payload.rules));

async function learning(projectKey) {
  const [records, rules] = await Promise.all([loadReviews(projectKey), loadRules(projectKey)]);
  return {
    areas: areaRecords(records),
    suggestions: suggestions(records, rules),
    rules,
    sample: records.some((r) => r.sample),
  };
}

resolver.define('getLearning', ({ payload }) => learning(payload.projectKey));

resolver.define('addSampleReviews', async ({ payload }) => {
  if (!(await canEditRules(payload.projectKey))) return { error: 'Only a project administrator can add sample reviews.' };
  await addSampleReviews(payload.projectKey);
  return learning(payload.projectKey);
});

// The project comes from Forge, not from the page.
resolver.define('getMap', ({ context }) => riskMap(context.extension.project.key));

resolver.define('getReport', ({ context }) => backtestProject(context.extension.project.key));
// Saves each open ticket's decision on the ticket, so Jira can search and report on it.
resolver.define('syncProject', async ({ payload }) => {
  const key = cleanKey(payload.projectKey);
  if (!(await canEditRules(key))) return { error: 'Only a project administrator can do this.' };
  const { rows } = await overview(key);
  const offset = Number(payload.offset) || 0;
  const batch = rows.slice(offset, offset + SYNC_BATCH);
  let failed = 0;
  for (let i = 0; i < batch.length; i += SYNC_PARALLEL) {
    const saved = await Promise.all(
      batch.slice(i, i + SYNC_PARALLEL).map((r) =>
        saveDecision(r.key, { level: r.level, state: r.state, agent: r.agent, reasons: [r.reason], areas: r.areas }),
      ),
    );
    failed += saved.filter((ok) => !ok).length;
  }
  return { done: offset + batch.length, total: rows.length, failed };
});
resolver.define('getCandidates', ({ payload }) => listCandidates(payload.projectKey));
resolver.define('setProblems', ({ payload }) => markProblems(payload.projectKey, payload));
resolver.define('getBacktest', ({ payload }) => backtestProject(payload.projectKey, payload.rules));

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
  const all = sampleHistory();
  let offset = Number(payload.offset) || 0;

  if (offset === 0) {
    // Tickets are created in order, so after a failure the loading carries on from where it stopped.
    const jql = `project = "${key}" AND labels = ${SAMPLE_LABEL}`;
    const found = await getJson(route`/rest/api/3/search/jql?jql=${jql}&fields=key&maxResults=100`);
    offset = found.issues?.length ?? 0;
    if (offset >= all.length) return { error: 'This project already has sample tickets.' };
  }

  const meta = await getJson(route`/rest/api/3/issue/createmeta/${key}/issuetypes`);
  const types = (meta.issueTypes ?? meta.values ?? []).filter((t) => !t.subtask);
  const type = types.find((t) => t.name === 'Task') ?? types[0];
  if (!type) return { error: 'No ticket type is available in this project.' };

  for (const ticket of all.slice(offset, offset + BATCH)) {
    const fields = {
      project: { key },
      issuetype: { id: type.id },
      summary: ticket.summary,
      labels: ticket.labels,
    };
    const description = {
      type: 'doc',
      version: 1,
      content: [{ type: 'paragraph', content: [{ type: 'text', text: ticket.description }] }],
    };
    let response = await createIssue({ ...fields, description, priority: { name: ticket.priority } });
    // Some projects do not allow priority to be set.
    if (response.status === 400) response = await createIssue({ ...fields, description });
    if (response.status === 400) response = await createIssue(fields);
    if (!response.ok) {
      return { error: `Jira refused to create a ticket (status ${response.status}). Try again to carry on from here.` };
    }
  }
  return { done: Math.min(offset + BATCH, all.length), total: all.length };
});

export const handler = resolver.getDefinitions();
