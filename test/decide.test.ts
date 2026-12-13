import { describe, expect, it } from 'vitest';
import { decide } from '../src/engine/decide';
import { areasOf, incidentsFrom, linksFrom, type JiraIssue } from '../src/jira/history';

describe('decide', () => {
  const incidents = [{ nodeId: 'login', ageDays: 5 }];

  it('clears low-risk work', () => {
    expect(decide({ areas: ['docs'] }, [], incidents).level).toBe('cleared');
  });

  it('asks for review on a sensitive area without history', () => {
    expect(decide({ areas: ['payments'] }, [], []).level).toBe('review');
  });

  it('keeps sensitive areas with incidents for humans', () => {
    const result = decide({ areas: ['login'] }, [], incidents);
    expect(result.level).toBe('humans');
    expect(result.reasons).toContain('login has 1 past incident.');
  });

  it('asks for review when nothing is known about the ticket', () => {
    expect(decide({ areas: [] }, [], incidents).level).toBe('review');
  });

  it('respects the humans-only label', () => {
    expect(decide({ areas: ['docs', 'humans-only'] }, [], []).level).toBe('humans');
  });
});

describe('Jira history', () => {
  const issue: JiraIssue = {
    key: 'T-1',
    fields: {
      components: [{ name: 'api' }],
      labels: ['incident', 'login'],
      created: '2026-12-01T00:00:00.000+0530',
    },
  };

  it('reads components and labels as areas', () => {
    expect(areasOf(issue)).toEqual(['api', 'login']);
  });

  it('links areas and records incidents', () => {
    expect(linksFrom([issue])).toEqual([['api', 'login']]);
    const found = incidentsFrom([issue], Date.parse('2026-12-11T00:00:00.000+0530'));
    expect(found.map((i) => i.nodeId)).toEqual(['api', 'login']);
    expect(found[0].ageDays).toBeCloseTo(10);
  });
});
