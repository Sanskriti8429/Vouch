import { describe, expect, it, vi } from 'vitest';

const incident = { key: 'T-1', fields: { labels: ['incident', 'login'], created: '2026-12-01T00:00:00.000Z' } };
const ticket = { key: 'T-2', fields: { labels: ['login'], project: { key: 'T' } } };

vi.mock('@forge/api', () => ({
  route: (strings: TemplateStringsArray, ...values: unknown[]) => String.raw({ raw: strings }, ...values),
  default: {
    asUser: () => ({
      requestJira: async (path: string) => ({
        ok: !path.includes('NOPE'),
        status: path.includes('NOPE') ? 404 : 200,
        json: async () => (path.startsWith('/rest/api/3/issue/') ? ticket : { issues: [ticket, incident] }),
      }),
    }),
  },
}));

vi.mock('@forge/kvs', () => ({ kvs: { get: async () => undefined, set: async () => {} } }));

// @ts-ignore plain JavaScript module
const { explainTicket, reviewRules } = await import('../src/rovo');

describe('Rovo actions', () => {
  it('explains a ticket from the key or the open page', async () => {
    expect(await explainTicket({ issueKey: 'T-2' })).toMatchObject({ decision: 'Humans only' });
    expect(await explainTicket({ context: { jira: { issueKey: 'T-2' } } })).toMatchObject({ issueKey: 'T-2' });
  });

  it('reports problems instead of guessing', async () => {
    expect(await explainTicket({})).toHaveProperty('error');
    expect(await explainTicket({ issueKey: 'NOPE-1' })).toHaveProperty('error');
  });

  it('runs the backtest', async () => {
    expect(await reviewRules({ projectKey: 'T' })).toMatchObject({ tickets: 1, sample: false });
  });
});
