import { assessTicket, backtestProject } from './jira/assess';

const LEVELS = { cleared: 'Cleared', review: 'Needs review', humans: 'Humans only' };

export async function explainTicket(payload) {
  const issueKey = payload?.issueKey || payload?.context?.jira?.issueKey;
  if (!issueKey) return { error: 'No ticket key was given. Ask the user which ticket they mean.' };
  try {
    const { level, reasons } = await assessTicket(issueKey);
    return { issueKey, decision: LEVELS[level], reasons };
  } catch {
    return { error: `Could not read ${issueKey}. It may not exist, or the user may not have access.` };
  }
}

export async function reviewRules(payload) {
  const projectKey = payload?.projectKey || payload?.context?.jira?.projectKey;
  if (!projectKey) return { error: 'No project key was given. Ask the user which project they mean.' };
  try {
    const result = await backtestProject(projectKey);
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
