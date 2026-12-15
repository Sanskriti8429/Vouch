import { kvs } from '@forge/kvs';
import { approvalState, type Approval, type ApprovalState } from '../engine/approval';
import { assessIssue, loadContext } from './assess';
import { cleanKey, search } from './client';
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

const NEEDS_ACTION: Record<ApprovalState, number> = { outdated: 0, waiting: 0, changes: 0, approved: 1, 'not-needed': 2 };
const SEVERITY = { humans: 0, review: 1, cleared: 2 };

/** Open tickets, with the ones waiting for a person first. */
export async function overview(projectKey: unknown) {
  const project = cleanKey(projectKey);
  const [context, open] = await Promise.all([
    loadContext(project),
    search(`project = "${project}" AND statusCategory != Done ORDER BY created DESC`),
  ]);
  // Incidents are history, not work waiting for review.
  const tickets = (open.issues ?? []).filter((i) => !isIncident(i));

  const rows: Row[] = await Promise.all(
    tickets.map(async (issue) => {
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
    }),
  );
  rows.sort((a, b) => NEEDS_ACTION[a.state] - NEEDS_ACTION[b.state] || SEVERITY[a.level] - SEVERITY[b.level]);
  return { rows, truncated: Boolean(open.nextPageToken) };
}
