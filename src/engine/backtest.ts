import { BUDGETS, curveOf, recommend, type Point, type Recommendation, type Replayed } from './budget';
import { choosePrior, type PriorChoice } from './choosePrior';
import { applyRules } from './decide';
import { DEFAULT_RULES, LEVELS, PRESETS, isSensitive, type Rules } from './rules';
import { areasOf, incidentsFrom, isAgent, isIncident, isProblem, linksFrom, type JiraIssue } from '../jira/history';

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
  /** What every level would have held and caught. */
  curve: Point[];
  /** A suggested level for each review budget; null when no level fits it. */
  budgets: { budget: number; recommendation: Recommendation | null }[];
  /** Areas that caused problems unusually often and are not yet marked sensitive. */
  suggestedAreas: { area: string; problems: number; tickets: number }[];
}

const PRIORITY_POLICY = 'Hold High and Highest priority';

const createdAt = (issue: JiraIssue) => Date.parse(issue.fields.created ?? '') || 0;

/** Replays tickets oldest first, judging each one only by what came before it. */
export function backtest(issues: JiraIssue[], rules: Rules = DEFAULT_RULES): Backtest {
  const ordered = [...issues].sort((a, b) => createdAt(a) - createdAt(b));
  const incidentKeys = new Set(ordered.filter(isIncident).map((i) => i.key));

  const replayed: Replayed[] = [];
  const byPriority = { name: PRIORITY_POLICY, held: 0, caught: 0 };
  const areas = new Map<string, { problems: number; tickets: number }>();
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
    const ticket = { areas: areasOf(issue), agent: isAgent(issue) };
    replayed.push({
      problem,
      held: LEVELS.map(
        (threshold) => applyRules(ticket, prior, incidents, { sensitive: rules.sensitive, threshold }).level !== 'cleared',
      ),
    });

    if (['High', 'Highest'].includes(issue.fields.priority?.name ?? '')) {
      byPriority.held++;
      if (problem) byPriority.caught++;
    }
    for (const area of ticket.areas) {
      const stats = areas.get(area) ?? { problems: 0, tickets: 0 };
      stats.tickets++;
      if (problem) stats.problems++;
      areas.set(area, stats);
    }
  });

  const curve = curveOf(replayed);
  const tickets = replayed.length;
  const problems = replayed.filter((r) => r.problem).length;
  const policies = [
    ...PRESETS.map((preset) => {
      const point = curve.find((p) => p.threshold === preset.threshold)!;
      return { name: preset.name, held: point.held, caught: point.caught };
    }),
    byPriority,
  ];
  const suggestedAreas = [...areas]
    .filter(([area, s]) => s.problems >= 3 && s.problems / s.tickets >= (1.5 * problems) / tickets)
    .filter(([area]) => area !== 'humans-only' && !isSensitive(area, rules))
    .map(([area, s]) => ({ area, ...s }))
    .sort((a, b) => b.problems / b.tickets - a.problems / a.tickets)
    .slice(0, 3);

  return {
    tickets,
    problems,
    policies,
    curve,
    budgets: BUDGETS.map((budget) => ({ budget, recommendation: recommend(replayed, budget) })),
    suggestedAreas,
  };
}
