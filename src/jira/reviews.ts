import { kvs, WhereConditions } from '@forge/kvs';
import type { ReviewRecord } from '../engine/learning';
import { cleanKey } from './client';

const MAX_RECORDS = 1000;
const prefix = (projectKey: string) => `review-${cleanKey(projectKey)}-`;

/** Each review is stored on its own, so two reviewers cannot overwrite each other. */
export async function recordReview(projectKey: string, record: ReviewRecord) {
  await kvs.set(`${prefix(projectKey)}${record.issueId}-${Date.parse(record.at)}`, record);
}

export async function loadReviews(projectKey: string): Promise<ReviewRecord[]> {
  const records: ReviewRecord[] = [];
  let cursor: string | undefined;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix(projectKey))).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany<ReviewRecord>();
    records.push(...page.results.map((r) => r.value));
    cursor = page.nextCursor;
  } while (cursor && records.length < MAX_RECORDS);
  return records;
}

/** Made-up review history for trying Vouch out. Fixed keys, so adding it twice changes nothing. */
export async function addSampleReviews(projectKey: string) {
  const reasons = ['No test for the changed response', 'Old clients were not considered'];
  const groups = [
    { area: 'docs', agent: true, approved: 14, sentBack: 0 },
    { area: 'search', agent: false, approved: 13, sentBack: 0 },
    { area: 'api', agent: false, approved: 4, sentBack: 4 },
  ];
  const records = groups.flatMap(({ area, agent, approved, sentBack }) =>
    Array.from({ length: approved + sentBack }, (_, i): ReviewRecord => ({
      issueId: `sample-${area}-${i}`,
      areas: [area],
      agent,
      outcome: i < sentBack ? 'changes' : 'approved',
      at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
      sample: true,
      ...(i < sentBack ? { note: `[Sample] ${reasons[i % reasons.length]}` } : {}),
    })),
  );
  for (const record of records) await recordReview(projectKey, record);
}
