import { route } from '@forge/api';
import { WhereConditions, kvs } from '@forge/kvs';
import { PROPERTY_KEY } from '../engine/decisionProperty';
import { SYNCED_PREFIX, chunks, dataKeys, dueProjects, syncedKey, type Synced } from '../engine/lifecycle';
import { asApp, cleanKey, jiraRequest, searchAll } from './client';
import { saveRows } from './decision';
import { overview } from './overview';

/** Remembers that a project's decisions are kept in Jira, so they are refreshed on a schedule. */
export async function markSynced(projectKey: unknown) {
  const project = cleanKey(projectKey);
  await kvs.set(syncedKey(project), { project, at: new Date().toISOString() } satisfies Synced);
}

/** Saves the decision on every open ticket of a project. */
export async function syncProject(project: string) {
  const { rows } = await overview(project);
  const failed = await saveRows(rows);
  return { tickets: rows.length, failed };
}

/** The daily refresh. Decisions can go stale when a new incident changes an area's risk. */
export async function refreshDue(budgetMs: number) {
  const started = Date.now();
  const marked = await kvs.query().where('key', WhereConditions.beginsWith(SYNCED_PREFIX)).limit(50).getMany<Synced>();
  let refreshed = 0;
  for (const project of dueProjects(marked.results.map((r) => r.value), 10)) {
    if (Date.now() - started > budgetMs) break;
    try {
      await asApp(() => syncProject(project));
      refreshed++;
    } catch (error) {
      console.error(`Vouch could not refresh ${project}`, error);
    }
    // Marked either way, so one broken project does not block the others every day.
    await markSynced(project);
  }
  return { refreshed };
}

const MAX_TICKETS = 300;

async function deleteByPrefix(prefix: string) {
  for (let round = 0; round < 50; round++) {
    const page = await kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100).getMany();
    if (page.results.length === 0) return;
    for (const group of chunks(page.results, 25)) await Promise.all(group.map((r) => kvs.delete(r.key)));
  }
}

/** Removes everything Vouch saved for a project. `more` says some tickets were left, so run it again. */
export async function deleteProjectData(projectKey: unknown) {
  const project = cleanKey(projectKey);
  const { keys, prefixes } = dataKeys(project);
  const { issues, truncated } = await searchAll(`project = "${project}" ORDER BY created DESC`, MAX_TICKETS);
  for (const group of chunks(issues, 10)) {
    await Promise.all(
      group.map(async (issue) => {
        await kvs.delete(`approval-${issue.id}`);
        // A ticket without the property answers 404, which is fine.
        await jiraRequest(true, route`/rest/api/3/issue/${issue.key}/properties/${PROPERTY_KEY}`, { method: 'DELETE' }).catch(() => {});
      }),
    );
  }
  for (const prefix of prefixes) await deleteByPrefix(prefix);
  // Settings go last, so a half finished run can be repeated.
  if (!truncated) for (const key of keys) await kvs.delete(key);
  return { tickets: issues.length, more: truncated };
}
