import type { Decision } from './decide';

export interface Approval {
  by: string;
  at: string;
  /** What the reviewer saw. If it changes, the approval no longer counts. */
  fingerprint: string;
}

export interface Reviewed {
  summary: string;
  areas: string[];
  level: Decision['level'];
}

export const fingerprint = ({ summary, areas, level }: Reviewed) =>
  JSON.stringify([summary, [...areas].sort(), level]);

export type ApprovalState = 'not-needed' | 'waiting' | 'approved' | 'outdated';

export function approvalState(ticket: Reviewed, approval?: Approval): ApprovalState {
  if (ticket.level === 'cleared') return 'not-needed';
  if (!approval) return 'waiting';
  return approval.fingerprint === fingerprint(ticket) ? 'approved' : 'outdated';
}

/** Why this person may not approve, or null if they may. */
export function refusal(userId: string, assigneeId: string | undefined, canEdit: boolean): string | null {
  if (!canEdit) return 'You need permission to edit this ticket to approve it.';
  if (assigneeId === userId) return 'The assignee cannot approve their own work. Ask someone else.';
  return null;
}
