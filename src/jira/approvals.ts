import { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { approvalState, fingerprint, refusal, type Approval } from '../engine/approval';
import { assessTicket } from './assess';
import { recordReview } from './reviews';
import { cleanKey, getJson } from './client';

const storageKey = (issueId: string) => `approval-${issueId}`;

/** What the panel and the agent show: the decision plus any approval. */
export async function ticketStatus(issueKey: unknown) {
  const ticket = await assessTicket(issueKey);
  const approval = await kvs.get<Approval>(storageKey(ticket.issueId));
  return {
    level: ticket.level,
    reasons: ticket.reasons,
    state: approvalState(ticket.reviewed, approval),
    approvedBy: approval?.by,
    approvedAt: approval?.at,
    note: approval?.note,
  };
}

/** Records a review. The user comes from Forge, never from the browser. */
export async function reviewTicket(issueKey: unknown, userId: string, outcome: unknown, note?: unknown) {
  const key = cleanKey(issueKey);
  const sentBack = outcome === 'changes';
  const why = String(note ?? '').trim().slice(0, 300);
  if (sentBack && !why) return { error: 'Say what needs to change before sending it back.' };
  const ticket = await assessTicket(key);
  if (ticket.level === 'cleared') return { error: 'This ticket does not need a review.' };

  const permissions = await getJson(route`/rest/api/3/mypermissions?issueKey=${key}&permissions=EDIT_ISSUES`);
  const reason = refusal(userId, ticket.assigneeId, Boolean(permissions.permissions?.EDIT_ISSUES?.havePermission));
  if (reason) return { error: reason };

  const approval: Approval = {
    by: userId,
    at: new Date().toISOString(),
    fingerprint: fingerprint(ticket.reviewed),
    outcome: sentBack ? 'changes' : 'approved',
    ...(sentBack ? { note: why } : {}),
  };
  await kvs.set(storageKey(ticket.issueId), approval);
  await recordReview(ticket.projectKey, {
    issueId: ticket.issueId,
    areas: ticket.reviewed.areas,
    agent: ticket.agent,
    outcome: approval.outcome!,
    at: approval.at,
  });
  return { status: await ticketStatus(key) };
}
