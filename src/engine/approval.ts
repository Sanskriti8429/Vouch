import type { Decision } from './decide';

export interface Approval {
  /** Missing on older records, which were all approvals. */
  outcome?: 'approved' | 'changes';
  /** Why the work was sent back. */
  note?: string;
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

export type ApprovalState = 'not-needed' | 'waiting' | 'approved' | 'changes' | 'outdated';

export function approvalState(ticket: Reviewed, approval?: Approval): ApprovalState {
  if (ticket.level === 'cleared') return 'not-needed';
  if (!approval) return 'waiting';
  if (approval.fingerprint !== fingerprint(ticket)) return 'outdated';
  return approval.outcome === 'changes' ? 'changes' : 'approved';
}

/** Why this person may not approve, or null if they may. */
export function refusal(userId: string, assigneeId: string | undefined, canEdit: boolean): string | null {
  if (!canEdit) return 'You need permission to edit this ticket to review it.';
  if (assigneeId === userId) return 'The assignee cannot review their own work. Ask someone else.';
  return null;
}
