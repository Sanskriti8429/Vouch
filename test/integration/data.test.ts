import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@forge/api', async () => (await import('../fake/forge')).apiModule);
vi.mock('@forge/kvs', async () => (await import('../fake/forge')).kvsModule);
import { jira, store } from '../fake/forge';
import { deleteProjectData, markSynced, refreshDue, syncProject } from '../../src/jira/data';
import { listCandidates, markProblems } from '../../src/jira/problems';
import { timing } from '../../src/jira/client';

const seed = (project: string, n = 3) => {
  jira.incident(`${project}-1`, ['login']);
  for (let i = 2; i <= n; i++) jira.add(`${project}-${i}`, { labels: ['login'], summary: `Work ${i}` });
};

beforeEach(() => {
  jira.reset();
  timing.sleep = async () => {};
});

describe('deleting a project\'s data', () => {
  it('removes everything for that project and nothing for another', async () => {
    seed('P');
    seed('PX');
    for (const p of ['P', 'PX']) {
      store.set(`rules-${p}`, { sensitive: [], threshold: 0.2 });
      store.set(`synced-${p}`, { project: p, at: 'x' });
      store.set(`review-${p}-10-1`, {});
      store.set(`useful-${p}-10-P-1`, {});
    }
    for (const issue of jira.issues) {
      store.set(`approval-${issue.id}`, { by: 'bob' });
      jira.props.set(issue.key, { level: 'humans' });
    }

    const result = await deleteProjectData('P');
    expect(result).toEqual({ tickets: 3, more: false });

    const keys = [...store.keys()];
    expect(keys.filter((k) => /^(review|useful)-P-|^rules-P$|^synced-P$/.test(k))).toEqual([]);
    expect(keys).toEqual(expect.arrayContaining(['rules-PX', 'synced-PX', 'review-PX-10-1', 'useful-PX-10-P-1']));
    expect(jira.props.has('P-2')).toBe(false);
    expect(jira.props.has('PX-2')).toBe(true);
    // Approvals of the other project's tickets stay.
    expect(keys.filter((k) => k.startsWith('approval-')).length).toBe(3);
  });

  it('keeps the settings until every ticket has been cleaned, so it can be run again', async () => {
    jira.incident('Q-1', ['login']);
    for (let i = 2; i <= 320; i++) jira.add(`Q-${i}`, { labels: ['login'] });
    store.set('rules-Q', {});
    const first = await deleteProjectData('Q');
    expect(first).toMatchObject({ tickets: 300, more: true });
    expect(store.has('rules-Q')).toBe(true);
  });

  it('copes with a ticket that never had the property', async () => {
    seed('P');
    await expect(deleteProjectData('P')).resolves.toMatchObject({ more: false });
  });
});

describe('saving decisions for a whole project', () => {
  it('saves every open ticket and skips incidents and finished work', async () => {
    seed('P', 4);
    jira.add('P-9', { labels: ['docs'] }, 'done');
    const result = await syncProject('P');
    expect(result).toEqual({ tickets: 3, failed: 0 });
    expect([...jira.props.keys()].sort()).toEqual(['P-2', 'P-3', 'P-4']);
  });

  it('counts the tickets Jira refused', async () => {
    seed('P', 4);
    jira.failing.set('/issue/P-3/properties', 403);
    expect(await syncProject('P')).toEqual({ tickets: 3, failed: 1 });
  });
});

describe('the daily refresh', () => {
  it('refreshes every marked project, oldest first, and marks them again', async () => {
    seed('A');
    seed('B');
    store.set('synced-B', { project: 'B', at: '2026-12-02T00:00:00Z' });
    store.set('synced-A', { project: 'A', at: '2026-12-01T00:00:00Z' });
    expect(await refreshDue(60000)).toEqual({ refreshed: 2 });
    const order = jira.writes().map((c) => c.path.match(/issue\/(\w)-/)![1]);
    expect(order[0]).toBe('A');
    expect(jira.props.has('A-2') && jira.props.has('B-2')).toBe(true);
    expect((store.get('synced-A') as { at: string }).at > '2026-12-19').toBe(true);
  });

  it('carries on when one project fails, and still marks it', async () => {
    seed('A');
    seed('B');
    store.set('synced-A', { project: 'A', at: '2026-12-01T00:00:00Z' });
    store.set('synced-B', { project: 'B', at: '2026-12-02T00:00:00Z' });
    jira.failing.set('project+%3D+%22A%22', 500);
    jira.failing.set('project%20%3D%20%22A%22', 500);
    const result = await refreshDue(60000);
    expect(jira.props.has('B-2')).toBe(true);
    expect(result.refreshed).toBeGreaterThanOrEqual(1);
    expect((store.get('synced-A') as { at: string }).at > '2026-12-19').toBe(true);
  });

  it('stops starting new projects when time is up', async () => {
    seed('A');
    store.set('synced-A', { project: 'A', at: '2026-12-01T00:00:00Z' });
    expect(await refreshDue(-1)).toEqual({ refreshed: 0 });
    expect(jira.props.size).toBe(0);
  });

  it('does nothing when no project has asked for it', async () => {
    expect(await refreshDue(60000)).toEqual({ refreshed: 0 });
  });

  it('remembers a project once its decisions are saved', async () => {
    await markSynced('P');
    expect(store.get('synced-P')).toMatchObject({ project: 'P' });
  });
});

describe('marking problem tickets', () => {
  beforeEach(() => {
    seed('P', 5);
    jira.add('X-1', {});
  });

  it('adds the label as the signed-in person, and removes it again', async () => {
    expect(await markProblems('P', { add: ['P-2', 'P-3'] })).toEqual({ done: 2, failed: [] });
    expect(jira.issues.find((i) => i.key === 'P-2')!.fields.labels).toContain('caused-incident');
    expect(jira.writes().every((c) => c.actor === 'user')).toBe(true);
    expect(await markProblems('P', { remove: ['P-2'] })).toEqual({ done: 1, failed: [] });
    expect(jira.issues.find((i) => i.key === 'P-2')!.fields.labels).not.toContain('caused-incident');
  });

  it('never touches another project, whatever the page sends', async () => {
    const result = await markProblems('P', { add: ['X-1', 'P-2; DROP'] });
    expect(result).toEqual({ done: 0, failed: [] });
    expect(jira.issues.find((i) => i.key === 'X-1')!.fields.labels).toEqual([]);
  });

  it('says which tickets Jira would not change', async () => {
    jira.failing.set('/issue/P-3', 403);
    expect(await markProblems('P', { add: ['P-2', 'P-3'] })).toEqual({ done: 1, failed: ['P-3'] });
  });

  it('lists finished work first and marks what is already counted', async () => {
    jira.add('P-8', { labels: ['login', 'caused-incident'] }, 'done');
    const list = await listCandidates('P');
    expect(list[0]).toMatchObject({ key: 'P-8', marked: true, done: true });
    expect(list.some((c) => c.key === 'P-1')).toBe(false);
  });
});
