import { describe, expect, it } from 'vitest';
import { decide, isSpotCheck } from '../src/engine/decide';
import { areaRecords, suggestions, wilson, type ReviewRecord } from '../src/engine/learning';
import { cleanRules, type Rules } from '../src/engine/rules';

const reviews = (area: string, approved: number, sentBack: number, agent = false): ReviewRecord[] =>
  Array.from({ length: approved + sentBack }, (_, i) => ({
    issueId: `${area}-${i}`,
    areas: [area],
    agent,
    outcome: i < sentBack ? ('changes' as const) : ('approved' as const),
    at: '2026-01-01T00:00:00.000Z',
  }));

const rules: Rules = { sensitive: ['login'], threshold: 0.12 };

describe('learning from reviews', () => {
  it('does not trust an area on a few clean reviews', () => {
    expect(wilson(0, 5).high).toBeGreaterThan(0.2);
    expect(suggestions(reviews('docs', 10, 0), rules)).toEqual([]);
    expect(suggestions(reviews('docs', 11, 0), rules)[0].action).toBe('trust');
  });

  it('suggests reviewing an area that is often sent back, but leaves sensitive ones alone', () => {
    expect(suggestions(reviews('api', 4, 4), rules)[0].action).toBe('sensitive');
    expect(suggestions(reviews('login', 20, 0), rules)).toEqual([]);
  });

  it('counts a ticket once, and keeps agents and people apart', () => {
    const again = [...reviews('docs', 0, 1), { ...reviews('docs', 1, 0)[0] }, ...reviews('docs', 1, 0, true)];
    expect(areaRecords(again)).toEqual([
      { area: 'docs', agent: false, reviewed: 1, sentBack: 1 },
      { area: 'docs', agent: true, reviewed: 1, sentBack: 0 },
    ]);
  });
});

describe('earned trust', () => {
  const since = new Date(Date.now() - 10 * 86_400_000).toISOString();
  const trusting: Rules = { ...rules, trusted: [{ area: 'ui', since }] };
  const old = [{ nodeId: 'ui', ageDays: 30 }];
  const key = Array.from({ length: 50 }, (_, i) => `P-${i}`).find((k) => !isSpotCheck(k))!;

  it('clears a trusted area that would otherwise be held', () => {
    expect(decide({ areas: ['ui'], key }, [], old, rules).level).toBe('review');
    expect(decide({ areas: ['ui'], key }, [], old, trusting).level).toBe('cleared');
  });

  it('does not extend trust from people to agents', () => {
    expect(decide({ areas: ['ui'], key, agent: true }, [], old, trusting).level).toBe('review');
  });

  it('suspends trust after a newer incident', () => {
    expect(decide({ areas: ['ui'], key }, [], [{ nodeId: 'ui', ageDays: 1 }], trusting).level).toBe('review');
  });

  it('still spot checks about one ticket in ten', () => {
    const checked = Array.from({ length: 2000 }, (_, i) => isSpotCheck(`P-${i}`)).filter(Boolean).length;
    expect(checked).toBeGreaterThan(150);
    expect(checked).toBeLessThan(250);
  });

  it('keeps trust when rules are saved', () => {
    expect(cleanRules(trusting).trusted).toEqual([{ area: 'ui', since }]);
  });
});
