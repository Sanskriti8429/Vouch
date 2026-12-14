import { ticketStatus } from './approvals';
import { asApp, cleanKey, getJson } from './client';
import { isIncident } from './history';
import { route } from '@forge/api';

const MESSAGES = {
  waiting: 'Vouch: a person needs to approve this ticket first. Open the Vouch panel on the ticket.',
  changes: 'Vouch: this ticket was sent back for changes. It needs a new approval.',
  outdated: 'Vouch: this ticket changed after its review. It needs a new approval.',
};

/** Decides whether a ticket may move on. It blocks when it cannot check, so nothing slips through unseen. */
export async function checkTransition(issueKey: unknown) {
  const key = cleanKey(issueKey);
  // A ticket being created has no key and nothing to review yet.
  if (!key) return { result: true };
  try {
    return await asApp(async () => {
      const issue = await getJson(route`/rest/api/3/issue/${key}?fields=labels,issuetype`);
      // Incidents are history, not work waiting for review.
      if (isIncident(issue)) return { result: true };
      const { state } = await ticketStatus(key);
      if (state === 'approved' || state === 'not-needed') return { result: true };
      return { result: false, errorMessage: MESSAGES[state] };
    });
  } catch (error) {
    console.error('Vouch could not check a transition', error);
    return { result: false, errorMessage: 'Vouch could not check this ticket. Try again, or ask a Jira administrator.' };
  }
}
