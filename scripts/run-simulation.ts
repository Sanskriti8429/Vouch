import { METHODS, simulate, type Options } from '../src/engine/simulate';

const SEEDS = 500;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const stderr = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1) / xs.length);
};
const pct = (x: number) => (100 * x).toFixed(1);

for (const drift of [false, true]) {
  for (const budgetShare of [0.15, 0.3, 0.5]) {
    const options: Omit<Options, 'seed'> = { drift, budgetShare };
    console.log(`\n${drift ? 'One area gets worse' : 'Stable'}, budget ${budgetShare * 100}%`);
    for (const method of METHODS) {
      const runs = Array.from({ length: SEEDS }, (_, seed) => simulate(method, { ...options, seed }));
      const caught = runs.map((r) => r.caught);
      console.log(
        `  ${method.padEnd(9)} caught ${pct(mean(caught))}% (±${pct(2 * stderr(caught))})` +
          `  effort ${pct(mean(runs.map((r) => r.effort)))}%`,
      );
    }
  }
}

for (const budgetShare of [0.15, 0.3, 0.5]) {
  console.log(`\nBlind spot, budget ${budgetShare * 100}%`);
  for (const method of METHODS) {
    const runs = Array.from({ length: SEEDS }, (_, seed) =>
      simulate(method, { seed, budgetShare, blindSpot: true }),
    );
    console.log(
      `  ${method.padEnd(9)} caught ${pct(mean(runs.map((r) => r.caught)))}%` +
        `  late docs failures caught ${pct(mean(runs.map((r) => r.docsLateCaught)))}%`,
    );
  }
}
