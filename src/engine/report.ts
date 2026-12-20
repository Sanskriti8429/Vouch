import { PRESETS } from './rules';

/** Approval states where a person still has something to do. */
export const WAITING_STATES = ['waiting', 'outdated', 'changes'];

/** Below this a replay says too little to be worth showing as evidence. */
export const MIN_TICKETS = 10;
export const MIN_PROBLEMS = 3;

interface CurvePoint {
  threshold: number;
  held: number;
  caught: number;
}

/** The part of a backtest the dashboard reads. */
export interface BacktestLike {
  tickets: number;
  problems: number;
  threshold: number;
  curve: CurvePoint[];
  policies: { name: string; held: number; caught: number }[];
}

export interface Spot {
  /** Share of tickets held for a person, 0 to 1. */
  x: number;
  /** Share of problem tickets among them, 0 to 1. */
  y: number;
  held: number;
  caught: number;
  threshold: number | null;
}

export interface Proof {
  tickets: number;
  problems: number;
  stance: string;
  /** Where the saved rules sit on the curve. */
  current: Spot;
  /** How many times better than reviewing the same number of tickets at random. Null when nothing is held. */
  lift: number | null;
  /** The curve, from nothing reviewed to the strictest level. */
  points: Spot[];
  /** A simple "hold High priority" rule, for comparison. */
  priority: Spot | null;
}

export function stanceName(threshold: number): string {
  const preset = PRESETS.find((p) => p.threshold === threshold);
  return preset ? preset.name.replace('Vouch, ', '').replace(/^./, (c) => c.toUpperCase()) : `Level ${threshold}`;
}

/** What the replay proves, or null when there is too little history to prove anything. */
export function proofOf(bt: BacktestLike | null | undefined): Proof | null {
  if (!bt || bt.tickets < MIN_TICKETS || bt.problems < MIN_PROBLEMS || bt.curve.length === 0) return null;
  const spot = (held: number, caught: number, threshold: number | null): Spot => ({
    x: held / bt.tickets,
    y: caught / bt.problems,
    held,
    caught,
    threshold,
  });

  const curve = bt.curve.map((p) => spot(p.held, p.caught, p.threshold)).sort((a, b) => a.x - b.x || a.y - b.y);
  // Levels that did exactly the same add nothing to the picture.
  const points = [spot(0, 0, null), ...curve.filter((p, i) => i === 0 || p.x !== curve[i - 1].x || p.y !== curve[i - 1].y)];

  const at = bt.curve.find((p) => p.threshold === bt.threshold);
  const nearest = [...bt.curve].sort((a, b) => Math.abs(a.threshold - bt.threshold) - Math.abs(b.threshold - bt.threshold))[0];
  const chosen = at ?? nearest;
  const current = spot(chosen.held, chosen.caught, chosen.threshold);

  const rule = bt.policies.find((p) => /priority/i.test(p.name));
  return {
    tickets: bt.tickets,
    problems: bt.problems,
    stance: stanceName(bt.threshold),
    current,
    lift: current.x > 0 ? current.y / current.x : null,
    points,
    priority: rule ? spot(rule.held, rule.caught, null) : null,
  };
}

/** The highest risk band among a ticket's areas, 0 when it has none. */
export function topBand(areas: string[], bands: Map<string, number>): number {
  return Math.max(0, ...areas.map((a) => bands.get(a) ?? 0));
}

/** Tickets waiting for a person first, then the riskiest. Ties keep their order. */
export function attentionOrder<T extends { state: string }>(rows: T[], band: (row: T) => number): T[] {
  const waiting = (row: T) => (WAITING_STATES.includes(row.state) ? 0 : 1);
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => waiting(a.row) - waiting(b.row) || band(b.row) - band(a.row) || a.index - b.index)
    .map((entry) => entry.row);
}
