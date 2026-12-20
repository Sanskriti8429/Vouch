import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@forge/api', async () => (await import('../fake/forge')).apiModule);
vi.mock('@forge/kvs', async () => (await import('../fake/forge')).kvsModule);
import { jira, store } from '../fake/forge';
import { rateWarning, reviewTicket, ticketStatus } from '../../src/jira/approvals';
import { checkTransition } from '../../src/jira/gate';
import { timing } from '../../src/jira/client';

beforeEach(() => {
  jira.reset();
  timing.sleep = async () => {};
  jira.incident('P-1', ['login']);
  jira.add('P-2', { labels: ['login'], summary: 'Change login timeout', assignee: { accountId: 'alice' } });
  jira.add('P-3', { labels: ['docs'], summary: 'Fix a typo in the guide' });
});

describe('reviewing a held ticket', () => {
  it('starts out waiting for a person', async () => {
    expect(await ticketStatus('P-2')).toMatchObject({ level: 'humans', state: 'waiting' });
  });

  it('records an approval, shows it on the ticket and in Jira searches', async () => {
    const result = await reviewTicket('P-2', 'bob', 'approved');
    expect(result.status).toMatchObject({ state: 'approved', approvedBy: 'bob' });
    expect(jira.props.get('P-2')).toMatchObject({ review: 'approved' });
    expect([...store.keys()].some((k) => k.startsWith('review-P-'))).toBe(true);
  });

  it('will not let the assignee approve their own ticket', async () => {
    const result = await reviewTicket('P-2', 'alice', 'approved');
    expect(result.error).toBeTruthy();
    expect((await ticketStatus('P-2')).state).toBe('waiting');
    expect(jira.props.has('P-2')).toBe(false);
  });

  it('will not let someone without edit permission approve', async () => {
    jira.permissions.EDIT_ISSUES = false;
    expect((await reviewTicket('P-2', 'bob', 'approved')).error).toBeTruthy();
  });

  it('asks why when sending a ticket back', async () => {
    expect((await reviewTicket('P-2', 'bob', 'changes', '  ')).error).toMatch(/what needs to change/i);
    const back = await reviewTicket('P-2', 'bob', 'changes', 'Needs a test');
    expect(back.status).toMatchObject({ state: 'changes', note: 'Needs a test' });
  });

  it('expires the approval when the ticket changes', async () => {
    await reviewTicket('P-2', 'bob', 'approved');
    jira.issues.find((i) => i.key === 'P-2')!.fields.summary = 'Rewrite login entirely';
    expect((await ticketStatus('P-2')).state).toBe('outdated');
  });

  it('refuses to review a ticket that needs no review', async () => {
    expect((await reviewTicket('P-3', 'bob', 'approved')).error).toBeTruthy();
  });

  it('records which past warnings helped', async () => {
    expect(await rateWarning('P-2', 'P-1', true)).toEqual({ saved: true });
    expect([...store.keys()].some((k) => k.startsWith('useful-P-'))).toBe(true);
  });
});

describe('the closing rule', () => {
  it('lets a ticket without a key through, such as one being created', async () => {
    expect(await checkTransition(undefined)).toEqual({ result: true });
  });

  it('blocks a held ticket until it is approved, then lets it through', async () => {
    expect(await checkTransition('P-2')).toMatchObject({ result: false, errorMessage: expect.stringMatching(/approve/i) });
    await reviewTicket('P-2', 'bob', 'approved');
    expect(await checkTransition('P-2')).toEqual({ result: true });
  });

  it('blocks again after a send back, and after the ticket changes', async () => {
    await reviewTicket('P-2', 'bob', 'changes', 'Needs a test');
    expect(await checkTransition('P-2')).toMatchObject({ result: false, errorMessage: expect.stringMatching(/sent back/i) });
    await reviewTicket('P-2', 'bob', 'approved');
    jira.issues.find((i) => i.key === 'P-2')!.fields.labels = ['login', 'extra'];
    expect(await checkTransition('P-2')).toMatchObject({ result: false });
  });

  it('lets a ticket that needs no review through', async () => {
    expect(await checkTransition('P-3')).toEqual({ result: true });
  });

  it('lets incidents through, because they are history', async () => {
    expect(await checkTransition('P-1')).toEqual({ result: true });
  });

  it('blocks when it cannot check, so nothing slips through unseen', async () => {
    jira.failing.set('/rest/api/3/search/jql', 500);
    expect(await checkTransition('P-2')).toMatchObject({ result: false, errorMessage: expect.stringMatching(/could not check/i) });
  });

  it('reads as the app, because workflow rules have no signed-in person', async () => {
    await checkTransition('P-2');
    expect(jira.calls.every((c) => c.actor === 'app')).toBe(true);
  });
});
