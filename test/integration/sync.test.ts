import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@forge/api', async () => (await import('../fake/forge')).apiModule);
vi.mock('@forge/kvs', async () => (await import('../fake/forge')).kvsModule);
import { jira } from '../fake/forge';
import { saveDecision } from '../../src/jira/decision';
import { syncFromEvent, syncIssue } from '../../src/jira/sync';
import { jiraRequest, timing } from '../../src/jira/client';
import { route } from '@forge/api';

beforeEach(() => {
  jira.reset();
  timing.sleep = async () => {};
  jira.incident('P-1', ['login']);
  jira.add('P-2', { labels: ['login'], summary: 'Change login timeout' });
  jira.add('P-3', { labels: ['docs'], summary: 'Fix a typo in the guide' });
});

describe('saving decisions on tickets', () => {
  it('saves the decision as the app, and only once when nothing changed', async () => {
    const first = await syncIssue('P-2');
    expect(first).toMatchObject({ saved: true });
    expect(jira.props.get('P-2')).toMatchObject({ level: 'humans', review: 'waiting', areas: ['login'] });
    expect(jira.writes().every((c) => c.actor === 'app')).toBe(true);

    const writes = jira.writes().length;
    expect(await syncIssue('P-2')).toEqual({ skipped: 'unchanged' });
    expect(jira.writes().length).toBe(writes);
  });

  it('leaves incidents alone', async () => {
    expect(await syncIssue('P-1')).toEqual({ skipped: 'incident' });
    expect(jira.props.has('P-1')).toBe(false);
  });

  it('writes a changed decision again', async () => {
    await syncIssue('P-2');
    jira.issues.find((i) => i.key === 'P-2')!.fields.labels = ['docs'];
    expect((await syncIssue('P-2'))).toMatchObject({ saved: true });
    expect(jira.props.get('P-2')).toMatchObject({ areas: ['docs'] });
  });

  it('ignores edits that cannot change a decision, so it never triggers itself', async () => {
    await syncFromEvent({ eventType: 'avi:jira:updated:issue', changelog: { items: [{ field: 'priority' }] }, issue: { key: 'P-2' } });
    await syncFromEvent({ eventType: 'avi:jira:updated:issue', changelog: { items: [] }, issue: { key: 'P-2' } });
    expect(jira.calls).toHaveLength(0);
  });

  it('syncs a new ticket from the event', async () => {
    await syncFromEvent({ eventType: 'avi:jira:created:issue', issue: { key: 'P-3' } });
    expect(jira.props.has('P-3')).toBe(true);
  });

  it('never throws into the edit, even when Jira is failing', async () => {
    jira.failing.set('/rest/api/3/issue/P-2', 500);
    await expect(syncFromEvent({ eventType: 'avi:jira:created:issue', issue: { key: 'P-2' } })).resolves.toBeUndefined();
    expect(jira.props.has('P-2')).toBe(false);
  });

  it('reports a refusal instead of pretending it saved', async () => {
    jira.failing.set('/properties/vouch', 403);
    expect(await saveDecision('P-2', { level: 'review', state: 'waiting' })).toBe(false);
  });
});

describe('when Jira is busy', () => {
  it('tries again after a rate limit and then succeeds', async () => {
    let calls = 0;
    const real = jira.failing;
    const wait = vi.fn(async () => {});
    timing.sleep = wait;
    // The first two answers are 429, the third is fine.
    Object.defineProperty(jira, 'failing', { configurable: true, get: () => ({ [Symbol.iterator]: function* () { if (calls++ < 2) yield ['/issue/P-2', 429]; } }) });
    const response = await jiraRequest(true, route`/rest/api/3/issue/P-2`);
    Object.defineProperty(jira, 'failing', { configurable: true, writable: true, value: real });
    expect(response.ok).toBe(true);
    expect(wait).toHaveBeenCalledTimes(2);
  });

  it('gives up after two retries rather than waiting forever', async () => {
    jira.failing.set('/issue/P-2', 503);
    const wait = vi.fn(async () => {});
    timing.sleep = wait;
    const response = await jiraRequest(true, route`/rest/api/3/issue/P-2`);
    expect(response.status).toBe(503);
    expect(wait).toHaveBeenCalledTimes(2);
  });

  it('does not retry a refusal', async () => {
    jira.failing.set('/issue/P-2', 403);
    const wait = vi.fn(async () => {});
    timing.sleep = wait;
    expect((await jiraRequest(true, route`/rest/api/3/issue/P-2`)).status).toBe(403);
    expect(wait).not.toHaveBeenCalled();
  });
});
