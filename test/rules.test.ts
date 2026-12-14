import { describe, expect, it, vi } from 'vitest';
import { decide } from '../src/engine/decide';
import { DEFAULT_RULES, cleanRules, isSensitive } from '../src/engine/rules';

const state = vi.hoisted(() => ({ store: new Map<string, unknown>(), admin: true, open: [] as any[] }));

vi.mock('@forge/kvs', () => ({
  kvs: { get: async (k: string) => state.store.get(k), set: async (k: string, v: unknown) => state.store.set(k, v) },
}));
vi.mock('@forge/api', () => ({
  route: (strings: TemplateStringsArray, ...values: unknown[]) => String.raw({ raw: strings }, ...values),
  default: {
    asUser: () => ({
      requestJira: async (path: string) => ({
        ok: true,
        json: async () =>
          path.includes('mypermissions')
            ? { permissions: { ADMINISTER_PROJECTS: { havePermission: state.admin } } }
            : { issues: path.includes('labels = incident') ? [] : state.open },
      }),
    }),
  },
}));

const { loadRules, saveRules } = await import('../src/jira/rulesStore');
const { overview } = await import('../src/jira/overview');

describe('rules', () => {
  it('matches whole words only', () => {
    expect(isSensitive('login-service', DEFAULT_RULES)).toBe(true);
    expect(isSensitive('author', DEFAULT_RULES)).toBe(false);
  });

  it('rejects unsafe input', () => {
    expect(cleanRules({ sensitive: [' Ledger ', 'ledger', ''], threshold: 99 })).toEqual({
      sensitive: ['ledger'],
      threshold: DEFAULT_RULES.threshold,
    });
  });

  it('judges agent work more strictly', () => {
    const incidents = [
      { nodeId: 'api', ageDays: 1 }, { nodeId: 'api', ageDays: 1 }, { nodeId: 'api', ageDays: 1 },
      { nodeId: 'ui', ageDays: 1 },
    ];
    const rules = { sensitive: [], threshold: 0.4 };
    expect(decide({ areas: ['ui'] }, [], incidents, rules).level).toBe('cleared');
    expect(decide({ areas: ['ui'], agent: true }, [], incidents, rules).level).toBe('review');
  });

  it('lets only administrators save', async () => {
    state.admin = false;
    expect(await saveRules('P', { sensitive: ['x'], threshold: 0.4 })).toHaveProperty('error');
    expect(await loadRules('P')).toEqual(DEFAULT_RULES);
    state.admin = true;
    await saveRules('P', { sensitive: ['docs'], threshold: 0.4 });
    expect(await loadRules('P')).toEqual({ sensitive: ['docs'], threshold: 0.4 });
  });

  it('lists waiting tickets first using the saved rules', async () => {
    state.open = [
      { id: '1', key: 'P-1', fields: { summary: 'Tidy', labels: ['ui'] } },
      { id: '2', key: 'P-2', fields: { summary: 'Guide', labels: ['docs'] } },
    ];
    const { rows } = await overview('P');
    expect(rows.map((r) => [r.key, r.state])).toEqual([['P-2', 'waiting'], ['P-1', 'not-needed']]);
  });
});
