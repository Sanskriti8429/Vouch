import { describe, expect, it } from 'vitest';
import { buildProperty, sameProperty, shouldSync } from '../src/engine/decisionProperty';

const decision = { level: 'humans', state: 'waiting', agent: false, reasons: ['Touches a sensitive area: login.'], areas: ['login'] };

describe('decision property', () => {
  it('keeps what Jira needs to search and show', () => {
    expect(buildProperty(decision)).toEqual({ level: 'humans', review: 'waiting', agent: false, reason: 'Touches a sensitive area: login.', areas: ['login'] });
  });

  it('copes with missing parts and trims long ones', () => {
    const p = buildProperty({ level: 'cleared', state: 'not-needed' });
    expect(p).toMatchObject({ agent: false, reason: '', areas: [] });
    expect(buildProperty({ ...decision, reasons: ['x'.repeat(500)] }).reason).toHaveLength(200);
  });

  it('recognises an unchanged decision, so nothing is rewritten', () => {
    const a = buildProperty(decision);
    expect(sameProperty({ ...a }, a)).toBe(true);
    expect(sameProperty({ ...a, review: 'approved' }, a)).toBe(false);
    expect(sameProperty(undefined, a)).toBe(false);
  });
});

describe('when to sync', () => {
  it('always syncs a new ticket', () => {
    expect(shouldSync({ eventType: 'avi:jira:created:issue' })).toBe(true);
  });

  it('syncs when something that can change the decision was edited', () => {
    for (const field of ['summary', 'labels', 'Component', 'assignee']) {
      expect(shouldSync({ eventType: 'avi:jira:updated:issue', changelog: { items: [{ field }] } })).toBe(true);
    }
  });

  it('ignores other edits and edits with no changes, so Vouch cannot trigger itself', () => {
    expect(shouldSync({ eventType: 'avi:jira:updated:issue', changelog: { items: [{ field: 'priority' }] } })).toBe(false);
    expect(shouldSync({ eventType: 'avi:jira:updated:issue', changelog: { items: [] } })).toBe(false);
  });

  it('syncs when it cannot tell what changed', () => {
    expect(shouldSync({ eventType: 'avi:jira:updated:issue' })).toBe(true);
  });
});
