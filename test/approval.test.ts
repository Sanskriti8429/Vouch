import { beforeEach, describe, expect, it, vi } from 'vitest';
import { approvalState, fingerprint, refusal } from '../src/engine/approval';

const state = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  ticket: { id: '10', key: 'T-2', fields: { summary: 'Change login', labels: ['login'], project: { key: 'T' } } } as any,
  canEdit: true,
}));

vi.mock('@forge/kvs', () => ({
  kvs: { get: async (k: string) => state.store.get(k), set: async (k: string, v: unknown) => state.store.set(k, v) },
}));
vi.mock('@forge/api', () => ({
  route: (strings: TemplateStringsArray, ...values: unknown[]) => String.raw({ raw: strings }, ...values),
  default: {
    asUser: () => ({
      requestJira: async (path: string) => ({
        ok: true,
        json: async () => {
          if (path.includes('mypermissions')) return { permissions: { EDIT_ISSUES: { havePermission: state.canEdit } } };
          return path.startsWith('/rest/api/3/issue/') ? state.ticket : { issues: [] };
        },
      }),
    }),
  },
}));

const { approveTicket, ticketStatus } = await import('../src/jira/approvals');

beforeEach(() => {
  state.store.clear();
  state.canEdit = true;
  state.ticket.fields.summary = 'Change login';
  delete state.ticket.fields.assignee;
});

describe('approval rules', () => {
  const reviewed = { summary: 'a', areas: ['x', 'y'], level: 'review' as const };

  it('ignores the order of areas', () => {
    const approval = { by: 'u', at: '', fingerprint: fingerprint(reviewed) };
    expect(approvalState({ ...reviewed, areas: ['y', 'x'] }, approval)).toBe('approved');
  });

  it('refuses people who cannot edit, and the assignee', () => {
    expect(refusal('u', undefined, false)).toContain('permission');
    expect(refusal('u', 'u', true)).toContain('assignee');
    expect(refusal('u', 'v', true)).toBeNull();
  });
});

describe('approving a ticket', () => {
  it('records who approved', async () => {
    expect((await ticketStatus('T-2')).state).toBe('waiting');
    await approveTicket('T-2', 'reviewer');
    expect(await ticketStatus('T-2')).toMatchObject({ state: 'approved', approvedBy: 'reviewer' });
  });

  it('expires when the ticket changes', async () => {
    await approveTicket('T-2', 'reviewer');
    state.ticket.fields.summary = 'Change something else';
    expect((await ticketStatus('T-2')).state).toBe('outdated');
  });

  it('does not save a refused approval', async () => {
    state.ticket.fields.assignee = { accountId: 'worker' };
    expect(await approveTicket('T-2', 'worker')).toHaveProperty('error');
    expect(state.store.size).toBe(0);
  });
});
