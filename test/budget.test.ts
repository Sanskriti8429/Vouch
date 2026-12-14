import { describe, expect, it } from 'vitest';
import { backtest } from '../src/engine/backtest';
import { bestWithin, recommend, type Point } from '../src/engine/budget';
import { LEVELS, cleanRules } from '../src/engine/rules';
import { isIncident, isProblem, type JiraIssue } from '../src/jira/history';

const point = (threshold: number, held: number, caught: number): Point => ({
  threshold, held, caught, tickets: 10, problems: 4,
});

describe('review budget', () => {
  it('catches the most within the budget, then holds the least', () => {
    const curve = [point(0.1, 8, 4), point(0.2, 5, 3), point(0.3, 4, 3), point(0.4, 2, 1)];
    expect(bestWithin(curve, 0.5)?.threshold).toBe(0.3);
    expect(bestWithin(curve, 0.1)).toBeNull();
  });

  it('picks the stricter of two levels that did the same', () => {
    expect(bestWithin([point(0.4, 4, 3), point(0.3, 4, 3)], 0.5)?.threshold).toBe(0.3);
  });

  it('chooses on older tickets and reports the newer ones', () => {
    const held = LEVELS.map(() => true);
    const replayed = Array.from({ length: 10 }, (_, i) => ({ held, problem: i >= 7 }));
    const result = recommend(replayed, 1)!;
    expect(result.chosenOn).toMatchObject({ tickets: 7, problems: 0 });
    expect(result.checkedOn).toMatchObject({ tickets: 3, problems: 3, caught: 3 });
  });

  it('can save any level the budget suggests', () => {
    expect(cleanRules({ sensitive: [], threshold: 0.32 }).threshold).toBe(0.32);
  });

  it('suggests an area that keeps causing problems', () => {
    const issues: JiraIssue[] = Array.from({ length: 12 }, (_, i) => ({
      key: `P-${i}`,
      fields: { labels: i < 4 ? ['export', 'caused-incident'] : ['docs'] },
    }));
    expect(backtest(issues).suggestedAreas).toEqual([{ area: 'export', problems: 4, tickets: 4 }]);
  });
});

describe('history without special labels', () => {
  const ticket = (fields: JiraIssue['fields']): JiraIssue => ({ key: 'P-1', fields });
  const link = (type: string) => ({
    type: { outward: 'causes' },
    outwardIssue: { key: 'P-2', fields: { issuetype: { name: type } } },
  });

  it('recognises incidents by work type', () => {
    expect(isIncident(ticket({ issuetype: { name: '[System] Incident' } }))).toBe(true);
    expect(isIncident(ticket({ issuetype: { name: 'Post-incident review' } }))).toBe(false);
  });

  it('counts a ticket that causes a bug, but not one the bug caused', () => {
    expect(isProblem(ticket({ issuelinks: [link('Bug')] }), new Set())).toBe(true);
    const { outwardIssue, type } = link('Bug');
    expect(isProblem(ticket({ issuelinks: [{ type, inwardIssue: outwardIssue }] }), new Set())).toBe(false);
  });
});
