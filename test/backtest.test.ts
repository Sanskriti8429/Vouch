import { describe, expect, it } from 'vitest';
import { backtest } from '../src/engine/backtest';
import type { JiraIssue } from '../src/jira/history';

const issue = (key: string, day: number, labels: string[], extra: JiraIssue['fields'] = {}): JiraIssue => ({
  key,
  fields: { labels, created: `2026-12-0${day}T00:00:00.000Z`, ...extra },
});

describe('backtest', () => {
  const issues = [
    issue('VT-1', 1, ['incident', 'login']),
    issue('VT-2', 2, ['login', 'caused-incident']),
    issue('VT-3', 3, ['docs']),
    issue('VT-4', 4, []),
  ];

  it('counts what each rule holds and catches', () => {
    const result = backtest([...issues].reverse());
    expect(result).toMatchObject({ tickets: 3, problems: 1 });
    expect(result.policies[1]).toEqual({ name: 'Vouch, balanced', held: 2, caught: 1 });
    expect(result.policies[3]).toMatchObject({ held: 0, caught: 0 });
  });

  it('counts a ticket linked to an incident as a problem', () => {
    const linked = issue('VT-5', 5, ['api'], {
      labels: ['api'],
      created: '2026-12-05T00:00:00.000Z',
      issuelinks: [{ outwardIssue: { key: 'VT-1' } }],
    });
    expect(backtest([...issues, linked]).problems).toBe(2);
  });

  it('does not use incidents from the future', () => {
    const result = backtest([issue('A', 1, ['search']), issue('B', 2, ['incident', 'search'])]);
    expect(result.policies[1].held).toBe(0);
  });
});
