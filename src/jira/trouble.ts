import { kvs, WhereConditions } from '@forge/kvs';
import type { ReviewRecord } from '../engine/learning';
import type { Trouble, Votes } from '../engine/similar';
import { cleanKey } from './client';
import { areasOf, textOf, type JiraIssue } from './history';

/** Incidents, changes that led to one, and work a reviewer sent back, each with what went wrong. */
export function troubleFrom(
  incidents: JiraIssue[],
  causes: JiraIssue[],
  others: JiraIssue[],
  reviews: ReviewRecord[],
): Trouble[] {
  const found = new Map<string, Trouble>();
  const add = (issue: JiraIssue, lesson: string) => {
    const entry = found.get(issue.key) ?? {
      key: issue.key,
      summary: String(issue.fields.summary ?? ''),
      text: textOf(issue),
      areas: areasOf(issue),
      lessons: [],
    };
    if (!entry.lessons.includes(lesson)) entry.lessons.push(lesson);
    found.set(issue.key, entry);
  };

  const incidentTitles = new Map(incidents.map((i) => [i.key, String(i.fields.summary ?? '')]));
  for (const issue of incidents) add(issue, 'This was an incident.');
  for (const issue of causes) {
    const linked = (issue.fields.issuelinks ?? [])
      .map((l) => l.outwardIssue?.key ?? l.inwardIssue?.key ?? '')
      .find((key) => incidentTitles.has(key));
    add(issue, linked ? `It led to ${linked}: ${incidentTitles.get(linked)}` : 'This change led to a problem.');
  }
  const byId = new Map([...incidents, ...causes, ...others].map((i) => [String((i as { id?: string }).id), i]));
  for (const review of reviews) {
    const issue = byId.get(review.issueId);
    if (issue && review.note) add(issue, `A reviewer asked: "${review.note}"`);
  }
  return [...found.values()];
}

const prefix = (projectKey: string) => `useful-${cleanKey(projectKey)}-`;

/** One vote per ticket and warning. Who voted is not stored. */
export async function recordVote(projectKey: string, issueId: string, pastKey: unknown, useful: unknown) {
  const past = cleanKey(pastKey);
  await kvs.set(`${prefix(projectKey)}${issueId}-${past}`, { pastKey: past, useful: Boolean(useful) });
}

export async function loadVotes(projectKey: string): Promise<Map<string, Votes>> {
  const votes = new Map<string, Votes>();
  let cursor: string | undefined;
  let read = 0;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix(projectKey))).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany<{ pastKey: string; useful: boolean }>();
    for (const { value } of page.results) {
      const total = votes.get(value.pastKey) ?? { useful: 0, notUseful: 0 };
      total[value.useful ? 'useful' : 'notUseful']++;
      votes.set(value.pastKey, total);
    }
    read += page.results.length;
    cursor = page.nextCursor;
  } while (cursor && read < 1000);
  return votes;
}
