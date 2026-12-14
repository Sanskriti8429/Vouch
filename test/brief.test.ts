import { describe, expect, it } from 'vitest';
import { buildBrief, type PastTicket } from '../src/engine/brief';
import type { ReviewRecord } from '../src/engine/learning';

const past = (key: string, areas: string[], created: number): PastTicket => ({ key, summary: key, areas, created });
const review = (note: string | undefined, areas: string[], at: string): ReviewRecord => ({
  issueId: at, areas, agent: false, outcome: note ? 'changes' : 'approved', at, note,
});

describe('review brief', () => {
  const incidents = [
    past('I-1', ['login'], 1), past('I-2', ['login', 'ui'], 3), past('I-3', ['docs'], 9),
    past('I-4', ['login'], 2), past('I-5', ['login'], 4), past('SELF', ['login'], 8),
  ];

  it('keeps the newest three from the same areas, never the ticket itself', () => {
    const brief = buildBrief(['login'], 'SELF', incidents, [], []);
    expect(brief.incidents.map((t) => t.key)).toEqual(['I-5', 'I-2', 'I-4']);
    expect(brief.incidents[1].areas).toEqual(['login']);
  });

  it('collects each send-back reason once, newest first', () => {
    const reviews = [
      review('No test', ['login'], '1'), review('No test', ['login'], '3'), review(undefined, ['login'], '4'),
      review('Wrong copy', ['docs'], '5'), review('Timeout', ['login'], '2'),
    ];
    expect(buildBrief(['login'], 'X', [], [], reviews).sentBack.map((s) => s.note)).toEqual(['No test', 'Timeout']);
  });
});
