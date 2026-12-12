import { describe, expect, it } from 'vitest';
import { choosePrior } from '../src/engine/choosePrior';
import type { Edge } from '../src/engine/risk';

// Two linked groups of components.
const edges: Edge[] = [
  ['a1', 'a2'], ['a2', 'a3'], ['a1', 'a3'],
  ['b1', 'b2'], ['b2', 'b3'], ['b1', 'b3'],
  ['c1', 'c2'], ['d1', 'd2'],
];

describe('choosePrior', () => {
  it('uses counts when there is too little history', () => {
    const choice = choosePrior(edges, [{ nodeId: 'a1', ageDays: 3 }]);
    expect(choice.method).toBe('count');
    expect(choice.hitRate).toBeNull();
    expect(choice.scores.get('a1')).toBe(1);
  });

  it('picks the graph when incidents move between linked components', () => {
    const order = ['a1', 'a2', 'a3'];
    const incidents = Array.from({ length: 30 }, (_, i) => ({
      nodeId: order[i % 3],
      ageDays: 300 - i * 10,
    }));
    // Oldest history only touches a1, so only the graph can foresee a2 and a3.
    const early = incidents.map((inc, i) => (i < 12 ? { ...inc, nodeId: 'a1' } : inc));
    const choice = choosePrior(edges, early);
    expect(choice.hitRate!.graph).toBeGreaterThan(choice.hitRate!.count);
    expect(choice.method).toBe('graph');
  });

  it('keeps counts when links add nothing', () => {
    const incidents = Array.from({ length: 30 }, (_, i) => ({ nodeId: 'c1', ageDays: 300 - i * 10 }));
    expect(choosePrior(edges, incidents).method).toBe('count');
  });

  it('handles no history at all', () => {
    const choice = choosePrior(edges, []);
    expect([...choice.scores.values()].every((s) => s === 0)).toBe(true);
  });
});
