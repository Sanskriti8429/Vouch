/** A small stand-in for Jira and Forge storage, so the code that talks to them can be tested. */
import type { JiraIssue } from '../../src/jira/history';

type Fields = JiraIssue['fields'] & { project?: { key: string } };
export interface FakeIssue { id: string; key: string; fields: Fields }

export const store = new Map<string, unknown>();

export const jira = {
  issues: [] as FakeIssue[],
  props: new Map<string, unknown>(),
  calls: [] as { actor: 'user' | 'app'; method: string; path: string }[],
  /** Paths containing any of these answer with the given status. */
  failing: new Map<string, number>(),
  permissions: { ADMINISTER_PROJECTS: true, EDIT_ISSUES: true } as Record<string, boolean>,
  reset() {
    this.issues = [];
    this.props.clear();
    this.calls = [];
    this.failing.clear();
    this.permissions = { ADMINISTER_PROJECTS: true, EDIT_ISSUES: true };
    store.clear();
  },
  add(key: string, fields: Partial<Fields> = {}, status = 'indeterminate'): FakeIssue {
    const project = key.split('-')[0];
    const issue: FakeIssue = {
      id: String(10000 + this.issues.length),
      key,
      fields: { summary: key, labels: [], components: [], created: new Date(Date.UTC(2026, 10, 1, 0, this.issues.length)).toISOString(), project: { key: project }, issuetype: { name: 'Task' }, status: { statusCategory: { key: status } }, issuelinks: [], ...fields } as Fields,
    };
    this.issues.push(issue);
    return issue;
  },
  incident(key: string, labels: string[]) {
    return this.add(key, { labels: ['incident', ...labels], issuetype: { name: 'Incident' } }, 'done');
  },
  writes() {
    return this.calls.filter((c) => c.method !== 'GET');
  },
};

const json = (status: number, body: unknown = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  json: async () => body,
});

function find(jql: string): FakeIssue[] {
  const project = /project = "([^"]+)"/.exec(jql)?.[1];
  let out = jira.issues.filter((i) => i.fields.project?.key === project);
  if (/statusCategory != Done/.test(jql)) out = out.filter((i) => i.fields.status?.statusCategory?.key !== 'done');
  if (/labels = incident/.test(jql)) {
    const ids = /issuetype in \(([^)]*)\)/.exec(jql)?.[1]?.split(',').map((s) => s.trim()) ?? [];
    out = out.filter((i) => i.fields.labels?.includes('incident') || ids.includes(i.fields.issuetype?.name === 'Incident' ? '2' : '1'));
  }
  return [...out].sort((a, b) => String(b.fields.created).localeCompare(String(a.fields.created)));
}

function respond(method: string, path: string, body?: string) {
  const [pathname, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  for (const [needle, status] of jira.failing) if (path.includes(needle)) return json(status);

  let m: RegExpExecArray | null;
  if ((m = /^\/rest\/api\/3\/issue\/([^/]+)\/properties\/vouch$/.exec(pathname))) {
    const key = m[1];
    if (method === 'PUT') { jira.props.set(key, JSON.parse(body ?? '{}')); return json(200); }
    if (method === 'DELETE') return json(jira.props.delete(key) ? 204 : 404);
    return jira.props.has(key) ? json(200, { value: jira.props.get(key) }) : json(404);
  }
  if ((m = /^\/rest\/api\/3\/issue\/([^/]+)$/.exec(pathname))) {
    const issue = jira.issues.find((i) => i.key === m![1]);
    if (!issue) return json(404);
    if (method === 'PUT') {
      for (const change of JSON.parse(body ?? '{}').update?.labels ?? []) {
        const labels = new Set(issue.fields.labels ?? []);
        if (change.add) labels.add(change.add);
        if (change.remove) labels.delete(change.remove);
        issue.fields.labels = [...labels];
      }
      return json(204);
    }
    return json(200, issue);
  }
  if (pathname === '/rest/api/3/search/jql') {
    const all = find(params.get('jql') ?? '');
    const from = Number(params.get('nextPageToken') ?? 0);
    const page = all.slice(from, from + 100);
    return json(200, { issues: page, ...(from + 100 < all.length ? { nextPageToken: String(from + 100) } : {}) });
  }
  if ((m = /^\/rest\/api\/3\/project\/([^/]+)$/.exec(pathname))) {
    return json(200, { issueTypes: [{ id: '1', name: 'Task' }, { id: '2', name: 'Incident' }] });
  }
  if (pathname === '/rest/api/3/mypermissions') {
    const names = (params.get('permissions') ?? '').split(',');
    return json(200, { permissions: Object.fromEntries(names.map((n) => [n, { havePermission: jira.permissions[n] ?? false }])) });
  }
  return json(404);
}

const actor = (who: 'user' | 'app') => ({
  requestJira: async (path: string, init: { method?: string; body?: string } = {}) => {
    const method = init.method ?? 'GET';
    jira.calls.push({ actor: who, method, path });
    return respond(method, path, init.body);
  },
});

const route = (strings: TemplateStringsArray, ...values: unknown[]) =>
  strings.reduce((out, s, i) => out + s + (i < values.length ? encodeURIComponent(String(values[i])) : ''), '');

export const apiModule = { default: { asUser: () => actor('user'), asApp: () => actor('app') }, route };

class Query {
  private prefix = '';
  private size = 100;
  private from = 0;
  where(_field: string, condition: { prefix: string }) { this.prefix = condition.prefix; return this; }
  limit(n: number) { this.size = n; return this; }
  cursor(c: string) { this.from = Number(c); return this; }
  async getMany() {
    const keys = [...store.keys()].filter((k) => k.startsWith(this.prefix)).sort();
    const page = keys.slice(this.from, this.from + this.size);
    return {
      results: page.map((key) => ({ key, value: store.get(key) })),
      ...(this.from + this.size < keys.length ? { nextCursor: String(this.from + this.size) } : {}),
    };
  }
}

export const kvsModule = {
  kvs: {
    get: async (k: string) => store.get(k),
    set: async (k: string, v: unknown) => { store.set(k, v); },
    delete: async (k: string) => { store.delete(k); },
    query: () => new Query(),
  },
  WhereConditions: { beginsWith: (prefix: string) => ({ prefix }) },
};
