import { describe, expect, it } from 'vitest';
import { choosePrior } from '../src/engine/choosePrior';
import { layout } from '../src/engine/layout';
import { buildMap } from '../src/engine/riskmap';
import { DEFAULT_RULES } from '../src/engine/rules';

const past = (key: string, areas: string[]) => ({ key, summary: key, areas, created: 0 });

describe('risk map', () => {
  const incidents = [past('I', ['login'])];
  const map = buildMap(
    [past('A', ['login', 'ui']), past('B', ['ui'])],
    incidents,
    [{ key: 'A', summary: 'A', areas: ['login'], waiting: true }],
    [['login', 'ui']],
    choosePrior([['login', 'ui']], [{ nodeId: 'login', ageDays: 1 }]),
    DEFAULT_RULES,
  );

  it('describes each area', () => {
    const login = map.areas.find((a) => a.name === 'login')!;
    expect(login).toMatchObject({ tickets: 1, sensitive: true });
    expect(login.waiting).toHaveLength(1);
    expect(login.incidents).toHaveLength(1);
    expect(login.risk).toBeGreaterThan(map.areas.find((a) => a.name === 'ui')!.risk);
  });

  it('keeps every area inside the picture, the same way each time', () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const placed = layout(names, [['a', 'b']], 760, 460);
    expect(placed).toEqual(layout(names, [['a', 'b']], 760, 460));
    for (const p of placed) {
      expect(p.x).toBeGreaterThanOrEqual(60);
      expect(p.x).toBeLessThanOrEqual(700);
      expect(p.y).toBeLessThanOrEqual(400);
    }
  });
});
