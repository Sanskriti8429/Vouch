import { LEVELS } from './rules';

/** One replayed ticket: whether each level would have held it, and whether it caused a problem. */
export interface Replayed {
  held: boolean[];
  problem: boolean;
}

export interface Point {
  threshold: number;
  held: number;
  caught: number;
  tickets: number;
  problems: number;
}

export function curveOf(replayed: Replayed[]): Point[] {
  const problems = replayed.filter((r) => r.problem).length;
  return LEVELS.map((threshold, i) => ({
    threshold,
    held: replayed.filter((r) => r.held[i]).length,
    caught: replayed.filter((r) => r.held[i] && r.problem).length,
    tickets: replayed.length,
    problems,
  }));
}

/** The level that catches the most within the budget; holding less breaks a tie. If two levels did exactly the same, the stricter one is safer. */
export function bestWithin(curve: Point[], budget: number): Point | null {
  const fits = curve.filter((p) => p.tickets > 0 && p.held / p.tickets <= budget);
  fits.sort((a, b) => b.caught - a.caught || a.held - b.held || a.threshold - b.threshold);
  return fits[0] ?? null;
}

export interface Recommendation {
  threshold: number;
  /** How it did on the older tickets it was chosen from. */
  chosenOn: Point;
  /** How it did on newer tickets that played no part in the choice. */
  checkedOn: Point;
}

/**
 * Picks a level using only the older 70% of tickets, then measures it on the newest 30%,
 * so the reported result is not flattered by the choice.
 */
export function recommend(replayed: Replayed[], budget: number): Recommendation | null {
  const split = Math.floor(replayed.length * 0.7);
  const chosenOn = bestWithin(curveOf(replayed.slice(0, split)), budget);
  if (!chosenOn) return null;
  const checkedOn = curveOf(replayed.slice(split)).find((p) => p.threshold === chosenOn.threshold)!;
  return { threshold: chosenOn.threshold, chosenOn, checkedOn };
}

export const BUDGETS = [0.2, 0.3, 0.4, 0.5, 0.6, 0.8];
