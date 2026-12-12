import { describe, expect, it } from 'vitest';
import { METHODS, simulate } from '../src/engine/simulate';

describe('simulate', () => {
  it('repeats exactly with the same seed', () => {
    expect(simulate('full', { seed: 7 })).toEqual(simulate('full', { seed: 7 }));
  });

  it('keeps results between 0 and 1', () => {
    for (const method of METHODS) {
      const { caught, effort } = simulate(method, { seed: 1, drift: true });
      expect(caught).toBeGreaterThanOrEqual(0);
      expect(caught).toBeLessThanOrEqual(1);
      expect(effort).toBeGreaterThan(0);
      expect(effort).toBeLessThan(0.5);
    }
  });

  it('catches everything when everything is reviewed', () => {
    expect(simulate('random', { seed: 3, budgetShare: 1 }).caught).toBe(1);
  });
});
