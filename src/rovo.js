import { ticketStatus } from './jira/approvals';
import { backtestProject } from './jira/assess';

const LEVELS = { cleared: 'Cleared', review: 'Needs review', humans: 'Humans only' };
const APPROVAL = {
  'not-needed': 'Not needed',
  waiting: 'Waiting for a person to approve',
  approved: 'Approved by a person',
  changes: 'Sent back by a reviewer for changes',
  outdated: 'Outdated: the ticket changed after approval',
};

export async function explainTicket(payload) {
  const issueKey = payload?.issueKey || payload?.context?.jira?.issueKey;
  if (!issueKey) return { error: 'No ticket key was given. Ask the user which ticket they mean.' };
  try {
    const { level, reasons, state, approvedAt } = await ticketStatus(issueKey);
    return { issueKey, decision: LEVELS[level], reasons, approval: APPROVAL[state], approvedAt };
  } catch {
    return { error: `Could not read ${issueKey}. It may not exist, or the user may not have access.` };
  }
}

export async function workBrief(payload) {
  const issueKey = payload?.issueKey || payload?.context?.jira?.issueKey;
  if (!issueKey) return { error: 'No ticket key was given. Ask which ticket the work is for.' };
  try {
    const { level, state, brief } = await ticketStatus(issueKey, { brief: true });
    return {
      issueKey,
      decision: LEVELS[level],
      approval: APPROVAL[state],
      similarPastProblems: brief.similar.map(({ key, summary, lessons, words }) => ({ key, summary, lessons, matchedOn: words })),
      pastIncidents: brief.incidents.map(({ key, summary, areas }) => ({ key, summary, areas })),
      changesThatCausedProblems: brief.causes.map(({ key, summary, areas }) => ({ key, summary, areas })),
      reviewerFeedbackOnEarlierWork: brief.sentBack,
    };
  } catch {
    return { error: `Could not read ${issueKey}. It may not exist, or the user may not have access.` };
  }
}

export async function reviewRules(payload) {
  const projectKey = payload?.projectKey || payload?.context?.jira?.projectKey;
  if (!projectKey) return { error: 'No project key was given. Ask the user which project they mean.' };
  try {
    const { curve, ...result } = await backtestProject(projectKey);
    return {
      ...result,
      warning: result.sample
        ? 'Includes made-up sample tickets. These figures are not evidence about the team.'
        : undefined,
    };
  } catch {
    return { error: `Could not read project ${projectKey}.` };
  }
}
