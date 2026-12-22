import { describe, expect, it } from 'vitest';
import { chunks, dataKeys, dueProjects } from '../src/engine/lifecycle';

describe('what Vouch saves for a project', () => {
  it('lists every place, so deleting leaves nothing behind', () => {
    expect(dataKeys('VD')).toEqual({ keys: ['rules-VD', 'synced-VD'], prefixes: ['review-VD-', 'useful-VD-'] });
  });

  it('does not let one project prefix match another', () => {
    // review-VD- must not also match review-VDX-1, so the separator is part of the prefix.
    const { prefixes } = dataKeys('VD');
    expect('review-VDX-1-2'.startsWith(prefixes[0])).toBe(false);
    expect('review-VD-10-2'.startsWith(prefixes[0])).toBe(true);
  });
});

describe('the daily refresh', () => {
  const marked = [
    { project: 'B', at: '2026-12-02T00:00:00Z' },
    { project: 'A', at: '2026-12-01T00:00:00Z' },
    { project: 'C', at: '2026-12-03T00:00:00Z' },
  ];

  it('refreshes the longest waiting projects first', () => {
    expect(dueProjects(marked, 2)).toEqual(['A', 'B']);
  });

  it('ignores damaged entries', () => {
    expect(dueProjects([...marked, { project: '', at: 'x' }, null as never], 10)).toEqual(['A', 'B', 'C']);
  });
});

describe('chunks', () => {
  it('splits into groups and keeps the rest', () => {
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunks([], 3)).toEqual([]);
  });
});
