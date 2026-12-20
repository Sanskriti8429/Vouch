import { buildMap } from '../engine/riskmap';
import { loadContext, pastTicket } from './assess';
import { cleanKey, search } from './client';
import { isIncident, linksFrom } from './history';
import { overview } from './overview';

export async function riskMap(projectKey: unknown) {
  const project = cleanKey(projectKey);
  const [context, recent, queue] = await Promise.all([
    loadContext(project),
    search(`project = "${project}" ORDER BY created DESC`),
    overview(project),
  ]);
  const issues = recent.issues ?? [];
  const history = issues.filter((i) => !isIncident(i)).map(pastTicket);
  const open = queue.rows.map((r) => ({
    key: r.key,
    summary: r.summary,
    areas: r.areas,
    waiting: ['waiting', 'outdated', 'changes'].includes(r.state),
  }));
  const map = buildMap(
    history,
    context.incidentIssues.map(pastTicket),
    open,
    linksFrom(issues),
    context.prior,
    context.rules,
  );
  return { ...map, project, queue: queue.rows, sample: issues.some((i) => i.fields.labels?.includes('vouch-sample')) };
}
