/** Where Vouch keeps a project's saved data, so it can be refreshed and removed. */
export const syncedKey = (project: string) => `synced-${project}`;
export const SYNCED_PREFIX = 'synced-';

export function dataKeys(project: string) {
  return {
    /** Single entries. */
    keys: [`rules-${project}`, syncedKey(project)],
    /** Groups of entries that share a start. */
    prefixes: [`review-${project}-`, `useful-${project}-`],
  };
}

export interface Synced {
  project: string;
  at: string;
}

/** The projects to refresh next: the ones refreshed longest ago go first, so none is starved. */
export function dueProjects(marked: Synced[], limit: number): string[] {
  return [...marked]
    .filter((m) => typeof m?.project === 'string' && m.project)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.project.localeCompare(b.project))
    .slice(0, limit)
    .map((m) => m.project);
}

/** Splits work into groups of a given size. */
export function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
