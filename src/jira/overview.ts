import { kvs } from '@forge/kvs';
import { approvalState, type Approval, type ApprovalState } from '../engine/approval';
import { assessIssue, loadContext } from './assess';
import { chunks } from '../engine/lifecycle';
import { cleanKey, searchAll } from './client';
import { isIncident } from './history';

export interface Row {
  key: string;
  summary: string;
  level: 'cleared' | 'review' | 'humans';
  state: ApprovalState;
  agent: boolean;
  reason: string;
  areas: string[];
}

/** Most open tickets read at once. More than this and the queue says so. */
const MAX_OPEN = 300;

const NEEDS_ACTION: Record<ApprovalState, number> = { outdated: 0, waiting: 0, changes: 0, approved: 1, 'not-needed': 2 };
const SEVERITY = { humans: 0, review: 1, cleared: 2 };

/** Open tickets, with the ones waiting for a person first. */
export async function overview(projectKey: unknown) {
  const project = cleanKey(projectKey);
  const [context, open] = await Promise.all([
    loadContext(project),
    searchAll(`project = "${project}" AND statusCategory != Done ORDER BY created DESC`, MAX_OPEN),
  ]);
  // Incidents are history, not work waiting for review.
  const tickets = open.issues.filter((i) => !isIncident(i));

  // Storage is read a few at a time, so a big project does not flood it.
  const rows: Row[] = [];
  for (const group of chunks(tickets, 25)) {
    rows.push(...(await Promise.all(group.map(async (issue) => {
      const ticket = assessIssue(issue, context);
      const approval = await kvs.get<Approval>(`approval-${ticket.issueId}`);
      return {
        key: issue.key,
        summary: ticket.reviewed.summary,
        level: ticket.level,
        state: approvalState(ticket.reviewed, approval),
        agent: ticket.agent,
        reason: ticket.reasons[0] ?? '',
        areas: ticket.reviewed.areas,
      };
    }))));
  }
  rows.sort((a, b) => NEEDS_ACTION[a.state] - NEEDS_ACTION[b.state] || SEVERITY[a.level] - SEVERITY[b.level]);
  return { rows, truncated: open.truncated };
}
