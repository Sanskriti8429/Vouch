import { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { buildBrief } from '../engine/brief';
import { findSimilar } from '../engine/similar';
import { approvalState, fingerprint, refusal, type Approval } from '../engine/approval';
import { assessTicket } from './assess';
import { loadReviews, recordReview } from './reviews';
import { loadVotes, recordVote, troubleFrom } from './trouble';
import { cleanKey, getJson } from './client';
import { saveDecision } from './decision';

const storageKey = (issueId: string) => `approval-${issueId}`;

/** What the panel and the agent show: the decision plus any approval. */
export async function ticketStatus(issueKey: unknown, options: { brief?: boolean } = {}) {
  const ticket = await assessTicket(issueKey);
  let brief;
  if (options.brief) {
    try {
      const reviews = await loadReviews(ticket.projectKey).catch(() => []);
      const votes = await loadVotes(ticket.projectKey).catch(() => new Map());
      const { incidentIssues, causeIssues, recentIssues } = ticket.history;
      const trouble = troubleFrom(incidentIssues, causeIssues, recentIssues, reviews);
      brief = {
        ...buildBrief(ticket.reviewed.areas, ticket.key, ticket.incidentTickets, ticket.causeTickets, reviews),
        similar: findSimilar({ key: ticket.key, text: ticket.text, areas: ticket.reviewed.areas }, trouble, votes),
      };
    } catch (error) {
      // The warnings are extra. The decision must still show.
      console.error('Vouch could not build the brief', error);
    }
  }
  const approval = await kvs.get<Approval>(storageKey(ticket.issueId));
  return {
    level: ticket.level,
    reasons: ticket.reasons,
    agent: ticket.agent,
    areas: ticket.reviewed.areas,
    state: approvalState(ticket.reviewed, approval),
    approvedBy: approval?.by,
    approvedAt: approval?.at,
    note: approval?.note,
    ...(brief ? { brief } : {}),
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
    ...(sentBack ? { note: why } : {}),
  });
  const status = await ticketStatus(key, { brief: true });
  // So the review shows in Jira searches straight away. It must not stop the review being recorded.
  await saveDecision(key, status);
  return { status };
}

/** Remembers whether a warning helped, so later matches are ranked better. */
export async function rateWarning(issueKey: unknown, pastKey: unknown, useful: unknown) {
  const ticket = await assessTicket(issueKey);
  await recordVote(ticket.projectKey, ticket.issueId, pastKey, useful);
  return { saved: true };
}
