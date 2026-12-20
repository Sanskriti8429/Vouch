import { describe, expect, it } from 'vitest';
import { backtest } from '../src/engine/backtest';
import { areasOf, linksFrom, type JiraIssue } from '../src/jira/history';
import { sampleHistory } from '../src/jira/sample';

const asIssues = (): JiraIssue[] =>
  sampleHistory().map((t, i) => ({
    key: `S-${i}`,
    fields: {
      labels: t.labels,
      priority: { name: t.priority },
      created: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
    },
  }));

describe('sample data', () => {
  it('is the same every time', () => {
    expect(sampleHistory()).toEqual(sampleHistory());
  });

  it('keeps marker labels out of the areas', () => {
    for (const issue of asIssues()) expect(areasOf(issue).length).toBeGreaterThanOrEqual(1);
    for (const issue of asIssues()) expect(areasOf(issue).length).toBeLessThanOrEqual(2);
  });

  it('has tickets that touch two areas, so risk can flow between them', () => {
    expect(linksFrom(asIssues()).length).toBeGreaterThanOrEqual(3);
  });

  it('has enough problem tickets to compare rules', () => {
    const result = backtest(asIssues());
    expect(result.tickets).toBe(40);
    expect(result.problems).toBeGreaterThanOrEqual(5);
  });
});
