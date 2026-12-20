import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@forge/api', async () => (await import('../fake/forge')).apiModule);
vi.mock('@forge/kvs', async () => (await import('../fake/forge')).kvsModule);
import { jira } from '../fake/forge';
import { backtestProject } from '../../src/jira/assess';
import { overview } from '../../src/jira/overview';
import { searchAll, timing } from '../../src/jira/client';

beforeEach(() => {
  jira.reset();
  timing.sleep = async () => {};
});

const fill = (project: string, n: number) => {
  jira.incident(`${project}-1`, ['login']);
  for (let i = 2; i <= n; i++) jira.add(`${project}-${i}`, { labels: [i % 3 ? 'login' : 'docs'], ...(i % 7 === 0 ? {} : {}) });
};

describe('big projects', () => {
  it('reads across pages and says when there was more', async () => {
    fill('P', 250);
    const all = await searchAll('project = "P" ORDER BY created DESC', 1000);
    expect(all.issues).toHaveLength(250);
    expect(all.truncated).toBe(false);
    const some = await searchAll('project = "P" ORDER BY created DESC', 100);
    expect(some.issues.length).toBeGreaterThanOrEqual(100);
    expect(some.truncated).toBe(true);
  });

  it('builds the queue for hundreds of open tickets and says it is cut short', async () => {
    fill('P', 340);
    const { rows, truncated } = await overview('P');
    expect(rows).toHaveLength(300);
    expect(truncated).toBe(true);
  });

  it('replays up to a thousand tickets and reports the rest as cut', async () => {
    fill('P', 1150);
    const result = await backtestProject('P');
    expect(result.tickets).toBeGreaterThan(900);
    expect(result.truncated).toBe(true);
    expect(result.readiness).toBeDefined();
  });

  it('replays a small project without cutting anything', async () => {
    fill('P', 40);
    expect((await backtestProject('P')).truncated).toBe(false);
  });
});
