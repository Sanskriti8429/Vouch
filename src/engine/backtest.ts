import { choosePrior, type PriorChoice } from './choosePrior';
import { applyRules } from './decide';
import { CAUSED_LABEL, areasOf, incidentsFrom, linksFrom, type JiraIssue } from '../jira/history';

export interface PolicyResult {
  name: string;
  /** Tickets this policy would have held for a person. */
  held: number;
  /** Problem tickets among those held. */
  caught: number;
}

export interface Backtest {
  tickets: number;
  problems: number;
  policies: PolicyResult[];
}

const THRESHOLDS = [
  { name: 'Vouch, strict', threshold: 0.1 },
  { name: 'Vouch, balanced', threshold: 0.2 },
  { name: 'Vouch, relaxed', threshold: 0.35 },
];
const PRIORITY_POLICY = 'Hold High and Highest priority';

const createdAt = (issue: JiraIssue) => Date.parse(issue.fields.created ?? '') || 0;
const isIncident = (issue: JiraIssue) => issue.fields.labels?.includes('incident') ?? false;

/** A problem ticket is labelled caused-incident or linked to an incident. */
function isProblem(issue: JiraIssue, incidentKeys: Set<string>): boolean {
  if (issue.fields.labels?.includes(CAUSED_LABEL)) return true;
  return (issue.fields.issuelinks ?? []).some((link) =>
    incidentKeys.has(link.inwardIssue?.key ?? link.outwardIssue?.key ?? ''),
  );
}

/** Replays tickets oldest first, judging each one only by what came before it. */
export function backtest(issues: JiraIssue[]): Backtest {
  const ordered = [...issues].sort((a, b) => createdAt(a) - createdAt(b));
  const incidentKeys = new Set(ordered.filter(isIncident).map((i) => i.key));
  const policies = [...THRESHOLDS.map((t) => t.name), PRIORITY_POLICY].map((name) => ({ name, held: 0, caught: 0 }));

  let tickets = 0;
  let problems = 0;
  let knownIncidents = -1;
  let prior: PriorChoice;

  ordered.forEach((issue, index) => {
    if (isIncident(issue)) return;
    const earlier = ordered.slice(0, index);
    const incidents = incidentsFrom(earlier, createdAt(issue));
    // Ranking only needs recalculating when a new incident has appeared.
    const seen = earlier.filter(isIncident).length;
    if (seen !== knownIncidents) {
      prior = choosePrior(linksFrom(earlier), incidents);
      knownIncidents = seen;
    }

    const problem = isProblem(issue, incidentKeys);
    tickets++;
    if (problem) problems++;

    const held = THRESHOLDS.map(
      (t) => applyRules({ areas: areasOf(issue) }, prior, incidents, t.threshold).level !== 'cleared',
    );
    held.push(['High', 'Highest'].includes(issue.fields.priority?.name ?? ''));
    held.forEach((isHeld, i) => {
      if (!isHeld) return;
      policies[i].held++;
      if (problem) policies[i].caught++;
    });
  });

  return { tickets, problems, policies };
}
