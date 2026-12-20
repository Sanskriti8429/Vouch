import { describe, expect, it } from 'vitest';
import { readiness, type Item } from '../src/engine/readiness';
import { cleanMarks, pickCandidates } from '../src/engine/marks';
import { CAUSED_LABEL, type JiraIssue } from '../src/jira/history';

const item = (areas: string[], over: Partial<Item> = {}): Item => ({ areas, incident: false, problem: false, ...over });
const many = (n: number, make: (i: number) => Item) => Array.from({ length: n }, (_, i) => make(i));

describe('readiness', () => {
  it('is ready with enough tickets, areas and known problems', () => {
    const items = many(20, (i) => item([i % 2 ? 'api' : 'ui'], { problem: i < 6 }));
    const result = readiness(items);
    expect(result.ready).toBe(true);
    expect(result.checks.every((c) => c.ok)).toBe(true);
  });

  it('says what to do for a project that has no components or labels', () => {
    const result = readiness(many(30, () => item([])));
    const areas = result.checks.find((c) => c.id === 'areas')!;
    expect(areas.ok).toBe(false);
    expect(areas.fix).toMatch(/component/i);
    expect(result.ready).toBe(false);
  });

  it('needs at least two areas, not one area on everything', () => {
    expect(readiness(many(20, () => item(['api']))).checks.find((c) => c.id === 'areas')!.ok).toBe(false);
  });

  it('asks for problem tickets when none are known', () => {
    const result = readiness(many(20, (i) => item([i % 2 ? 'api' : 'ui'])));
    const problems = result.checks.find((c) => c.id === 'problems')!;
    expect(problems.ok).toBe(false);
    expect(problems.fix).toMatch(/list below/);
  });

  it('keeps incident tickets out of the count of tickets to learn from', () => {
    const items = [...many(12, (i) => item([i % 2 ? 'api' : 'ui'])), ...many(4, () => item(['api'], { incident: true }))];
    const result = readiness(items);
    expect(result.tickets).toBe(12);
    expect(result.incidents).toBe(4);
  });

  it('handles an empty project', () => {
    const result = readiness([]);
    expect(result.ready).toBe(false);
    expect(result.tickets).toBe(0);
  });
});

const issue = (key: string, fields: Partial<JiraIssue['fields']> = {}): JiraIssue => ({ key, fields: { summary: key, ...fields } });

describe('marking problem tickets', () => {
  it('lists finished work first and shows what is already counted', () => {
    const issues = [
      issue('P-1', { labels: ['api'], status: { statusCategory: { key: 'indeterminate' } } }),
      issue('P-2', { labels: ['api', CAUSED_LABEL], status: { statusCategory: { key: 'done' } } }),
      issue('P-3', { labels: ['ui'], status: { statusCategory: { key: 'done' } }, issuelinks: [{ type: { outward: 'causes' }, outwardIssue: { key: 'P-9', fields: { issuetype: { name: 'Incident' } } } }] }),
      issue('P-9', { issuetype: { name: 'Incident' } }),
    ];
    const list = pickCandidates(issues, new Set(['P-9']));
    expect(list.map((c) => c.key)).toEqual(['P-2', 'P-3', 'P-1']);
    expect(list[0]).toMatchObject({ marked: true, linked: false, areas: ['api'] });
    expect(list[1]).toMatchObject({ marked: false, linked: true });
  });

  it('only accepts ticket keys from this project, once each', () => {
    const marks = cleanMarks('VD', { add: ['vd-1', 'VD-1', 'OTHER-2', 'VD-3; DROP', 7, 'VD-4'], remove: ['VD-4', 'VD-5'] });
    expect(marks.add).toEqual(['VD-1', 'VD-4']);
    expect(marks.remove).toEqual(['VD-5']);
  });

  it('copes with nonsense and caps how many it will change', () => {
    expect(cleanMarks('VD', { add: 'VD-1', remove: null })).toEqual({ add: [], remove: [] });
    const many = Array.from({ length: 80 }, (_, i) => `VD-${i + 1}`);
    expect(cleanMarks('VD', { add: many }).add).toHaveLength(30);
  });
});
