import { CAUSED_LABEL, isIncident, isProblem, areasOf, type JiraIssue } from '../jira/history';

export interface Candidate {
  key: string;
  summary: string;
  areas: string[];
  /** Carries the caused-incident label, so it can be unticked. */
  marked: boolean;
  /** Already counted because it is linked to an incident, so there is nothing to tick. */
  linked: boolean;
  done: boolean;
}

export const MAX_MARKS = 30;
const LIST_SIZE = 25;

/** Recent tickets a person could mark as having caused a problem, finished work first. */
export function pickCandidates(issues: JiraIssue[], incidentKeys: Set<string>): Candidate[] {
  const candidates = issues
    .filter((issue) => !isIncident(issue))
    .map((issue): Candidate => {
      const marked = issue.fields.labels?.includes(CAUSED_LABEL) ?? false;
      return {
        key: issue.key,
        summary: String(issue.fields.summary ?? ''),
        areas: areasOf(issue),
        marked,
        linked: !marked && isProblem(issue, incidentKeys),
        done: issue.fields.status?.statusCategory?.key === 'done',
      };
    });
  // A stable sort keeps newest first within each group.
  return [...candidates.filter((c) => c.done), ...candidates.filter((c) => !c.done)].slice(0, LIST_SIZE);
}

const KEY = /^[A-Z][A-Z0-9_]*-\d+$/;

/** Accepts whatever the page sent and keeps only ticket keys of this project. Nothing can be in both lists. */
export function cleanMarks(project: string, input: { add?: unknown; remove?: unknown }) {
  const keys = (value: unknown) =>
    Array.isArray(value)
      ? [...new Set(value.map((k) => String(k).trim().toUpperCase()).filter((k) => KEY.test(k) && k.startsWith(`${project.toUpperCase()}-`)))]
      : [];
  const add = keys(input.add).slice(0, MAX_MARKS);
  const remove = keys(input.remove)
    .filter((k) => !add.includes(k))
    .slice(0, MAX_MARKS);
  return { add, remove };
}
