import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ projectLookupFails: true }));

vi.mock('@forge/api', () => ({
  route: (strings: TemplateStringsArray, ...values: unknown[]) => String.raw({ raw: strings }, ...values),
  default: {
    asUser: () => ({
      requestJira: async (path: string) => ({
        ok: !(state.projectLookupFails && path.startsWith('/rest/api/3/project/')),
        status: 500,
        json: async () => ({ issueTypes: [{ id: '9', name: 'Incident' }] }),
      }),
    }),
    asApp: () => ({ requestJira: async () => ({ ok: false, status: 500, json: async () => ({}) }) }),
  },
}));

const { incidentJql } = await import('../src/jira/client');

describe('incident query', () => {
  it('falls back to the incident label when work types cannot be read', async () => {
    expect(await incidentJql('P')).toBe('project = "P" AND (labels = incident) ORDER BY created DESC');
  });

  it('adds the incident work type when it can', async () => {
    state.projectLookupFails = false;
    expect(await incidentJql('P')).toContain('issuetype in (9)');
  });
});
