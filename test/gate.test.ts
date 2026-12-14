import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  labels: ['login'] as string[],
  broken: false,
  actors: [] as string[],
}));

vi.mock('@forge/kvs', () => ({
  kvs: { get: async (k: string) => state.store.get(k), set: async (k: string, v: unknown) => state.store.set(k, v) },
}));
vi.mock('@forge/api', () => {
  const as = (name: string) => () => ({
    requestJira: async (path: string) => {
      state.actors.push(name);
      return {
        ok: !state.broken,
        status: 500,
        json: async () => {
          if (path.includes('mypermissions')) return { permissions: { EDIT_ISSUES: { havePermission: true } } };
          if (!path.startsWith('/rest/api/3/issue/')) return { issues: [] };
          return { id: '7', key: 'P-7', fields: { summary: 'Change', labels: state.labels, project: { key: 'P' } } };
        },
      };
    },
  });
  return {
    route: (strings: TemplateStringsArray, ...values: unknown[]) => String.raw({ raw: strings }, ...values),
    default: { asUser: as('user'), asApp: as('app') },
  };
});

const { checkTransition } = await import('../src/jira/gate');
const { reviewTicket } = await import('../src/jira/approvals');
const run = () => checkTransition('P-7');

beforeEach(() => {
  state.store.clear();
  state.labels = ['login'];
  state.broken = false;
  state.actors = [];
});

describe('closing gate', () => {
  it('blocks a held ticket until it is approved', async () => {
    expect(await run()).toMatchObject({ result: false });
    await reviewTicket('P-7', 'reviewer', 'approved');
    expect(await run()).toEqual({ result: true });
  });

  it('stays blocked when the work was sent back', async () => {
    await reviewTicket('P-7', 'reviewer', 'changes', 'Add a test');
    expect(await run()).toMatchObject({ result: false });
  });

  it('lets cleared tickets and incidents through', async () => {
    state.labels = ['docs'];
    expect(await run()).toEqual({ result: true });
    state.labels = ['login', 'incident'];
    expect(await run()).toEqual({ result: true });
  });

  it('reads as the app, and blocks when it cannot check', async () => {
    await run();
    expect(new Set(state.actors)).toEqual(new Set(['app']));
    state.broken = true;
    expect(await run()).toMatchObject({ result: false });
  });
});
