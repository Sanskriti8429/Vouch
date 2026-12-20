import { route } from '@forge/api';
import { backtest } from '../engine/backtest';
import { readiness } from '../engine/readiness';
import type { PastTicket } from '../engine/brief';
import { choosePrior, type PriorChoice } from '../engine/choosePrior';
import { applyRules } from '../engine/decide';
import { cleanRules, type Rules } from '../engine/rules';
import { FIELDS, cleanKey, getJson, incidentJql, search } from './client';
import { SAMPLE_LABEL, areasOf, incidentsFrom, isAgent, isIncident, isProblem, linksFrom, textOf, type JiraIssue } from './history';
import { loadRules } from './rulesStore';

export { cleanKey, getJson };

/** Replaying is fast. The limit is how many pages Jira can return inside one request. */
const MAX_ISSUES = 1000;

export interface Context {
  rules: Rules;
  incidentIssues: JiraIssue[];
  prior: PriorChoice;
  /** Recent changes that led to a problem. */
  causeIssues: JiraIssue[];
  recentIssues: JiraIssue[];
}

export const pastTicket = (issue: JiraIssue): PastTicket => ({
  key: issue.key,
  summary: String(issue.fields.summary ?? ''),
  areas: areasOf(issue),
  created: Date.parse(issue.fields.created ?? '') || 0,
});

/** The project history every decision is based on. The panel and the queue share it, so they agree. */
export async function loadContext(projectKey: string): Promise<Context> {
  const project = cleanKey(projectKey);
  const [rules, recent, past] = await Promise.all([
    loadRules(project),
    search(`project = "${project}" ORDER BY created DESC`),
    incidentJql(project).then((jql) => search(jql)),
  ]);
  const incidentIssues = past.issues ?? [];
  const prior = choosePrior(linksFrom(recent.issues ?? []), incidentsFrom(incidentIssues));
  const incidentKeys = new Set(incidentIssues.map((i) => i.key));
  const causeIssues = (recent.issues ?? []).filter((i) => !incidentKeys.has(i.key) && isProblem(i, incidentKeys));
  return { rules, incidentIssues, prior, causeIssues, recentIssues: recent.issues ?? [] };
}

export function assessIssue(issue: JiraIssue & { id?: string }, context: Context) {
  const areas = areasOf(issue);
  const agent = isAgent(issue);
  // A ticket is never counted as its own history.
  const incidents = incidentsFrom(context.incidentIssues.filter((i) => i.key !== issue.key));
  const decision = applyRules({ areas, agent, key: issue.key }, context.prior, incidents, context.rules);
  return {
    ...decision,
    agent,
    issueId: String(issue.id),
    assigneeId: issue.fields.assignee?.accountId,
    reviewed: { summary: String(issue.fields.summary ?? ''), areas, level: decision.level },
  };
}

export async function assessTicket(issueKey: unknown) {
  const key = cleanKey(issueKey);
  const issue = await getJson(route`/rest/api/3/issue/${key}?fields=${FIELDS}`);
  const projectKey: string = issue.fields.project.key;
  const context = await loadContext(projectKey);
  return {
    ...assessIssue(issue, context),
    projectKey,
    key,
    text: textOf(issue),
    history: context,
    incidentTickets: context.incidentIssues.map(pastTicket),
    causeTickets: context.causeIssues.map(pastTicket),
  };
}

/** Replays the project with the saved rules, or with draft rules being tried out. */
export async function backtestProject(projectKey: unknown, draft?: unknown) {
  const project = cleanKey(projectKey);
  const rules = draft ? cleanRules(draft) : await loadRules(project);
  const jql = `project = "${project}" ORDER BY created DESC`;
  const issues: JiraIssue[] = [];
  let token = '';
  do {
    const page = await search(jql, token);
    issues.push(...(page.issues ?? []));
    token = page.nextPageToken ?? '';
  } while (token && issues.length < MAX_ISSUES);

  const sample = issues.some((i) => i.fields.labels?.includes(SAMPLE_LABEL));
  const incidentKeys = new Set(issues.filter(isIncident).map((i) => i.key));
  const state = readiness(
    issues.map((i) => ({ areas: areasOf(i), incident: isIncident(i), problem: isProblem(i, incidentKeys) })),
  );
  return { ...backtest(issues, rules), readiness: state, threshold: rules.threshold, truncated: Boolean(token), sample };
}
