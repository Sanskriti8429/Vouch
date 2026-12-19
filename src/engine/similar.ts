/** Finds past trouble worded like the ticket in hand, so no components or labels are needed. */

export interface Trouble {
  key: string;
  summary: string;
  /** Summary and description together. */
  text: string;
  areas: string[];
  /** What went wrong, in one line each. */
  lessons: string[];
}

export interface Match {
  key: string;
  summary: string;
  lessons: string[];
  /** The words both tickets share, so people can judge the match for themselves. */
  words: string[];
  score: number;
}

export interface Votes {
  useful: number;
  notUseful: number;
}

const MIN_SCORE = 0.12;
const MIN_WORDS = 2;

// Common words, and words nearly every ticket has.
const STOP = new Set(
  ('the and for with that this from into after before when then than are was were has have had not but all any can ' +
    'its our out use new now one more some same sample ticket issue task change changes update add fix make ' +
    'should would could will does did been being also only very').split(' '),
);

const stem = (word: string) =>
  (word.length > 5 ? word.replace(/(ing|ed|es|s)$/, '') : word.length > 3 ? word.replace(/s$/, '') : word).replace(
    /(?<=....)e$/,
    '',
  );

export function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w))
    .map(stem);
}

/** 1 with no votes; towards 2 when people find a warning useful, towards 0 when they do not. */
export const weightFor = (votes: Votes = { useful: 0, notUseful: 0 }) =>
  (2 * (votes.useful + 1)) / (votes.useful + votes.notUseful + 2);

export function findSimilar(
  ticket: { key: string; text: string; areas: string[] },
  past: Trouble[],
  votes: Map<string, Votes> = new Map(),
  limit = 3,
): Match[] {
  const candidates = past.filter((p) => p.key !== ticket.key);
  const documents = candidates.map((p) => words(p.text));
  const mine = words(ticket.text);

  const seenIn = new Map<string, number>();
  for (const document of [mine, ...documents]) {
    for (const word of new Set(document)) seenIn.set(word, (seenIn.get(word) ?? 0) + 1);
  }
  // Rare words say more than common ones (TF-IDF).
  const vector = (document: string[]) => {
    const v = new Map<string, number>();
    for (const word of document) {
      v.set(word, (v.get(word) ?? 0) + Math.log(1 + (documents.length + 1) / seenIn.get(word)!));
    }
    const length = Math.hypot(...v.values()) || 1;
    for (const [word, weight] of v) v.set(word, weight / length);
    return v;
  };

  const a = vector(mine);
  return candidates
    .map((p, i) => {
      const b = vector(documents[i]);
      const shared = [...a.keys()].filter((w) => b.has(w)).sort((x, y) => a.get(y)! * b.get(y)! - a.get(x)! * b.get(x)!);
      const cosine = shared.reduce((sum, w) => sum + a.get(w)! * b.get(w)!, 0);
      const sameArea = p.areas.some((area) => ticket.areas.includes(area));
      const score = cosine * (sameArea ? 1.25 : 1) * weightFor(votes.get(p.key));
      return { key: p.key, summary: p.summary, lessons: p.lessons, words: shared.slice(0, 4), score, shared: shared.length };
    })
    .filter((m) => m.shared >= MIN_WORDS && m.score >= MIN_SCORE)
    .sort((x, y) => y.score - x.score)
    // Tickets with the same title say the same thing once.
    .filter((m, i, all) => all.findIndex((o) => o.summary === m.summary) === i)
    .slice(0, limit)
    .map(({ shared: _, ...match }) => match);
}
