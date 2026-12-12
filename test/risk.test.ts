import { describe, expect, it } from 'vitest';
import { incidentPageRank, priorFailure, selectForReview, updatedFailure } from '../src/engine/risk';

describe('incidentPageRank', () => {
  const edges: [string, string][] = [['login', 'T1'], ['docs', 'T2']];

  it('ranks tickets near an incident above unrelated ones', () => {
    const rank = incidentPageRank(edges, [{ nodeId: 'login', ageDays: 0 }]);
    expect(rank.get('T1')!).toBeGreaterThan(rank.get('T2')!);
    expect([...rank.values()].reduce((a, b) => a + b)).toBeCloseTo(1);
  });

  it('weights recent incidents more', () => {
    const rank = incidentPageRank(edges, [
      { nodeId: 'login', ageDays: 0 },
      { nodeId: 'docs', ageDays: 365 },
    ]);
    expect(rank.get('T1')!).toBeGreaterThan(rank.get('T2')!);
  });

  it('gives zero scores when there is no history', () => {
    const rank = incidentPageRank(edges, []);
    expect(rank.get('T1')).toBe(0);
    expect(priorFailure(0, rank.size)).toBe(0.05);
  });
});

describe('updatedFailure', () => {
  it('keeps the prior with no reviews', () => {
    expect(updatedFailure(0.2, [])).toBe(0.2);
  });

  it('moves towards the review record', () => {
    const reviews = Array.from({ length: 20 }, (_, i) => ({ failed: i === 0, probability: 1 }));
    expect(updatedFailure(0.2, reviews)).toBeCloseTo(0.1);
  });

  it('gives audit results more weight', () => {
    const result = updatedFailure(0.2, [
      { failed: false, probability: 1 },
      { failed: true, probability: 0.05 },
    ]);
    expect(result).toBeCloseTo((10 * 0.2 + 2 * (20 / 21)) / 12);
  });

  it('rejects an impossible probability', () => {
    expect(() => updatedFailure(0.2, [{ failed: true, probability: 0 }])).toThrow(RangeError);
  });
});

describe('selectForReview', () => {
  const tickets = [
    { id: 'typo', failureProbability: 0.05, impact: 1, reviewMinutes: 10 },
    { id: 'login', failureProbability: 0.4, impact: 10, reviewMinutes: 30 },
  ];

  it('spends the budget on the riskiest work first', () => {
    expect(selectForReview(tickets, 30, 0)).toEqual([{ id: 'login', reason: 'risk', probability: 1 }]);
  });

  it('does not audit unless asked', () => {
    expect(selectForReview(tickets, 30, undefined, () => 0)).toHaveLength(1);
  });

  it('audits skipped tickets at the audit rate', () => {
    const picked = selectForReview(tickets, 30, 0.05, () => 0.01);
    expect(picked[1]).toEqual({ id: 'typo', reason: 'audit', probability: 0.05 });
  });
});
