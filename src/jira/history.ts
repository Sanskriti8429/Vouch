import type { Edge, Incident } from '../engine/risk';

export interface IssueLink {
  type?: { outward?: string; inward?: string };
  inwardIssue?: LinkedIssue;
  outwardIssue?: LinkedIssue;
}

interface LinkedIssue {
  key: string;
  fields?: { issuetype?: { name: string } };
}

export interface JiraIssue {
  id?: string;
  key: string;
  fields: {
    components?: { name: string }[];
    labels?: string[];
    created?: string;
    priority?: { name: string };
    assignee?: { accountId?: string; accountType?: string } | null;
    summary?: string;
    /** Atlassian's document format. */
    description?: unknown;
    issuetype?: { name: string };
    issuelinks?: IssueLink[];
    status?: { statusCategory?: { key?: string } };
  };
}

const INCIDENT_LABEL = 'incident';
/** Marks a ticket whose change led to a problem. It is an outcome, not an area. */
export const CAUSED_LABEL = 'caused-incident';
/** Marks made-up demo tickets. */
export const SAMPLE_LABEL = 'vouch-sample';

const NOT_AREAS = [INCIDENT_LABEL, CAUSED_LABEL, SAMPLE_LABEL];

/** Jira marks agents and other apps with the account type "app". */
export const isAgent = (issue: JiraIssue) => issue.fields.assignee?.accountType === 'app';

/** Matches "Incident" and "[System] Incident", but not "Post-incident review". */
export const isIncidentType = (name = '') => /incident/i.test(name) && !/review/i.test(name);

/** An incident is a ticket of an incident work type, or one labelled "incident". */
export const isIncident = (issue: JiraIssue) =>
  (issue.fields.labels?.includes(INCIDENT_LABEL) ?? false) || isIncidentType(issue.fields.issuetype?.name);

/**
 * A change led to a problem if it is labelled caused-incident, is linked to an incident,
 * or "causes" a bug.
 */
export function isProblem(issue: JiraIssue, incidentKeys: Set<string>): boolean {
  if (issue.fields.labels?.includes(CAUSED_LABEL)) return true;
  return (issue.fields.issuelinks ?? []).some((link) => {
    const other = link.outwardIssue ?? link.inwardIssue;
    if (!other) return false;
    if (incidentKeys.has(other.key) || isIncidentType(other.fields?.issuetype?.name)) return true;
    const causes = link.outwardIssue && /^causes$/i.test(link.type?.outward ?? '');
    return Boolean(causes) && /bug/i.test(other.fields?.issuetype?.name ?? '');
  });
}

function plain(node: unknown): string {
  const { text, content } = (node ?? {}) as { text?: string; content?: unknown[] };
  return [text ?? '', ...(content ?? []).map(plain)].join(' ');
}

/** The title and description as ordinary text. */
export const textOf = (issue: JiraIssue) =>
  `${issue.fields.summary ?? ''} ${plain(issue.fields.description)}`.slice(0, 4000).trim();

export function areasOf(issue: JiraIssue): string[] {
  const components = (issue.fields.components ?? []).map((c) => c.name);
  const labels = (issue.fields.labels ?? []).filter((l) => !NOT_AREAS.includes(l));
  return [...new Set([...components, ...labels])];
}

/** Areas that appear on the same issue are linked. */
export function linksFrom(issues: JiraIssue[]): Edge[] {
  const edges = new Map<string, Edge>();
  for (const issue of issues) {
    const areas = areasOf(issue).filter((a) => a !== 'humans-only').sort();
    for (let i = 0; i < areas.length; i++) {
      for (let j = i + 1; j < areas.length; j++) {
        edges.set(JSON.stringify([areas[i], areas[j]]), [areas[i], areas[j]]);
      }
    }
  }
  return [...edges.values()];
}

export function incidentsFrom(issues: JiraIssue[], now = Date.now()): Incident[] {
  return issues
    .filter(isIncident)
    .flatMap((issue) => {
      const ageDays = Math.max(0, (now - Date.parse(issue.fields.created ?? '')) / 86_400_000) || 0;
      return areasOf(issue).map((nodeId) => ({ nodeId, ageDays }));
    });
}
