import { describe, expect, it } from 'vitest';
import { attentionOrder, proofOf, stanceName, topBand, type BacktestLike } from '../src/engine/report';

const bt = (over: Partial<BacktestLike> = {}): BacktestLike => ({
  tickets: 40,
  problems: 9,
  threshold: 0.25,
  curve: [
    { threshold: 0.65, held: 6, caught: 2 },
    { threshold: 0.4, held: 14, caught: 5 },
    { threshold: 0.25, held: 20, caught: 7 },
    { threshold: 0.12, held: 23, caught: 8 },
    { threshold: 0.08, held: 23, caught: 8 },
  ],
  policies: [
    { name: 'Vouch, balanced', held: 20, caught: 7 },
    { name: 'Hold High and Highest priority', held: 10, caught: 5 },
  ],
  ...over,
});

describe('proofOf', () => {
  it('says nothing when there is too little history', () => {
    expect(proofOf(null)).toBeNull();
    expect(proofOf(bt({ tickets: 6 }))).toBeNull();
    expect(proofOf(bt({ problems: 2 }))).toBeNull();
    expect(proofOf(bt({ curve: [] }))).toBeNull();
  });

  it('measures the saved rules against reviewing at random', () => {
    const proof = proofOf(bt())!;
    expect(proof.current.x).toBeCloseTo(0.5);
    expect(proof.current.y).toBeCloseTo(7 / 9);
    expect(proof.lift).toBeCloseTo(7 / 9 / 0.5);
    expect(proof.stance).toBe('Balanced');
  });

  it('draws the curve from nothing reviewed, left to right, without repeats', () => {
    const { points } = proofOf(bt())!;
    expect(points[0]).toMatchObject({ x: 0, y: 0, threshold: null });
    expect(points.map((p) => p.x)).toEqual([...points.map((p) => p.x)].sort((a, b) => a - b));
    // The two strictest levels did the same, so only one is drawn.
    expect(points).toHaveLength(5);
  });

  it('compares with a priority rule', () => {
    const { priority } = proofOf(bt())!;
    expect(priority).toMatchObject({ held: 10, caught: 5 });
    expect(priority!.x).toBeCloseTo(0.25);
    expect(proofOf(bt({ policies: [] }))!.priority).toBeNull();
  });

  it('uses the nearest level when the saved one is not on the curve', () => {
    expect(proofOf(bt({ threshold: 0.26 }))!.current.threshold).toBe(0.25);
  });

  it('has no lift when nothing would be held', () => {
    const empty = bt({ curve: [{ threshold: 0.25, held: 0, caught: 0 }] });
    expect(proofOf(empty)!.lift).toBeNull();
  });
});

describe('stanceName', () => {
  it('names the three presets and describes any other level', () => {
    expect(stanceName(0.12)).toBe('Strict');
    expect(stanceName(0.4)).toBe('Relaxed');
    expect(stanceName(0.32)).toBe('Level 0.32');
  });
});

describe('attention order', () => {
  const bands = new Map([['billing', 3], ['docs', 0], ['ui', 1]]);
  const rows = [
    { key: 'A', state: 'approved', areas: ['billing'] },
    { key: 'B', state: 'waiting', areas: ['docs'] },
    { key: 'C', state: 'changes', areas: ['billing'] },
    { key: 'D', state: 'waiting', areas: ['ui'] },
    { key: 'E', state: 'waiting', areas: ['ui'] },
    { key: 'F', state: 'not-needed', areas: [] },
  ];

  it('puts waiting tickets first, riskiest first, and keeps ties in order', () => {
    const sorted = attentionOrder(rows, (r) => topBand(r.areas, bands));
    expect(sorted.map((r) => r.key)).toEqual(['C', 'D', 'E', 'B', 'A', 'F']);
  });

  it('treats a ticket with no known area as the lowest risk', () => {
    expect(topBand([], bands)).toBe(0);
    expect(topBand(['unknown'], bands)).toBe(0);
    expect(topBand(['docs', 'billing'], bands)).toBe(3);
  });
});
