import type { Edge, Incident } from '../engine/risk';

export interface JiraIssue {
  key: string;
  fields: {
    components?: { name: string }[];
    labels?: string[];
    created?: string;
    priority?: { name: string };
    issuelinks?: { inwardIssue?: { key: string }; outwardIssue?: { key: string } }[];
  };
}

const INCIDENT_LABEL = 'incident';
/** Marks a ticket whose change led to a problem. It is an outcome, not an area. */
export const CAUSED_LABEL = 'caused-incident';
/** Marks made-up demo tickets. */
export const SAMPLE_LABEL = 'vouch-sample';

const NOT_AREAS = [INCIDENT_LABEL, CAUSED_LABEL, SAMPLE_LABEL];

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
    .filter((issue) => issue.fields.labels?.includes(INCIDENT_LABEL))
    .flatMap((issue) => {
      const ageDays = Math.max(0, (now - Date.parse(issue.fields.created ?? '')) / 86_400_000) || 0;
      return areasOf(issue).map((nodeId) => ({ nodeId, ageDays }));
    });
}
