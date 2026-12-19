import { describe, expect, it } from 'vitest';
import { findSimilar, weightFor, words, type Trouble } from '../src/engine/similar';
import { sampleHistory } from '../src/jira/sample';
import { troubleFrom } from '../src/jira/trouble';

const past: Trouble[] = sampleHistory()
  .map((t, i) => ({ ...t, key: `S-${i}` }))
  .filter((t) => t.labels.includes('incident'))
  .map((t) => ({ key: t.key, summary: t.summary, text: `${t.summary} ${t.description}`, areas: [], lessons: [] }));

const ask = (text: string, votes = new Map()) => findSimilar({ key: 'NEW', text, areas: [] }, past, votes);

describe('similar past problems', () => {
  it('finds them from wording alone, and says which words matched', () => {
    const [first] = ask('Rename fields in the orders API response');
    expect(first.summary).toMatch(/orders|API/i);
    expect(first.words.length).toBeGreaterThanOrEqual(2);
  });

  it('stays quiet about unrelated work', () => {
    expect(ask('Order new office chairs')).toEqual([]);
    expect(ask('Update the ticket')).toEqual([]);
  });

  it('treats plurals alike', () => {
    expect(words('invoices invoice')).toEqual(['invoic', 'invoic']);
  });

  it('ranks by what people found useful', () => {
    expect(weightFor()).toBe(1);
    expect(weightFor({ useful: 0, notUseful: 8 })).toBeLessThan(0.25);
    const [first] = ask('Rename fields in the orders API response');
    const votes = new Map([[first.key, { useful: 0, notUseful: 20 }]]);
    expect(ask('Rename fields in the orders API response', votes).map((m) => m.key)).not.toContain(first.key);
  });

  it('collects what went wrong, including what reviewers asked for', () => {
    const issue = { id: '5', key: 'P-5', fields: { summary: 'Change export', description: { content: [{ text: 'CSV' }] } } };
    const review = { issueId: '5', areas: [], agent: false, outcome: 'changes' as const, at: '', note: 'Add a test' };
    expect(troubleFrom([], [], [issue], [review])).toMatchObject([
      { key: 'P-5', text: 'Change export  CSV', lessons: ['A reviewer asked: "Add a test"'] },
    ]);
  });
});
