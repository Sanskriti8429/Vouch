import { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { DEFAULT_RULES, cleanRules, type Rules } from '../engine/rules';
import { cleanKey, getJson } from './client';

const storageKey = (projectKey: string) => `rules-${cleanKey(projectKey)}`;

export async function loadRules(projectKey: string): Promise<Rules> {
  const saved = await kvs.get<Rules>(storageKey(projectKey));
  return saved ? cleanRules(saved) : DEFAULT_RULES;
}

/** Only a project administrator may change what needs review. */
export async function canEditRules(projectKey: string): Promise<boolean> {
  const result = await getJson(
    route`/rest/api/3/mypermissions?projectKey=${cleanKey(projectKey)}&permissions=ADMINISTER_PROJECTS`,
  );
  return Boolean(result.permissions?.ADMINISTER_PROJECTS?.havePermission);
}

export async function saveRules(projectKey: string, input: unknown) {
  if (!(await canEditRules(projectKey))) return { error: 'Only a project administrator can change the rules.' };
  const rules = cleanRules(input);
  await kvs.set(storageKey(projectKey), rules);
  return { rules };
}
