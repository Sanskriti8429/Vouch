export interface Rules {
  /** Areas that always need a person. */
  sensitive: string[];
  /** Estimated risk at which any other area is held. */
  threshold: number;
  /** Areas that have earned trust through reviews, for people's work and for agents' work. */
  trusted?: Trust[];
  agentTrusted?: Trust[];
}

export interface Trust {
  area: string;
  /** When trust was granted. A later incident in the area suspends it. */
  since: string;
}

function cleanTrust(input: unknown): Trust[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((t) => ({
      area: String(t?.area ?? '').slice(0, 100),
      since: Number.isNaN(Date.parse(t?.since)) ? new Date().toISOString() : String(t.since),
    }))
    .filter((t) => t.area)
    .slice(0, 50);
}

/** An average area scores about 0.33, so these mean: any history, about average, well above average. */
export const PRESETS = [
  { name: 'Vouch, strict', label: 'Strict: hold areas with almost any incident history', threshold: 0.12 },
  { name: 'Vouch, balanced', label: 'Balanced: hold areas near or above average risk', threshold: 0.25 },
  { name: 'Vouch, relaxed', label: 'Relaxed: hold only areas well above average risk', threshold: 0.4 },
];

export const AGENT_THRESHOLD = PRESETS[0].threshold;

export const DEFAULT_RULES: Rules = {
  sensitive: ['auth', 'authentication', 'authorization', 'login', 'payment', 'payments', 'billing', 'security'],
  threshold: PRESETS[1].threshold,
};

/** Every level the review budget can recommend, strictest first. */
export const LEVELS = [0.08, 0.12, 0.18, 0.25, 0.32, 0.4, 0.5, 0.65];

/** Accepts whatever the browser sent and returns something safe to store. */
export function cleanRules(input: unknown): Rules {
  const raw = (input ?? {}) as { sensitive?: unknown; threshold?: unknown; trusted?: unknown; agentTrusted?: unknown };
  const sensitive = Array.isArray(raw.sensitive)
    ? [...new Set(raw.sensitive.map((s) => String(s).trim().toLowerCase().slice(0, 50)).filter(Boolean))].slice(0, 30)
    : DEFAULT_RULES.sensitive;
  const threshold = LEVELS.includes(raw.threshold as number) ? (raw.threshold as number) : DEFAULT_RULES.threshold;
  const rules: Rules = { sensitive, threshold };
  const trusted = cleanTrust(raw.trusted);
  const agentTrusted = cleanTrust(raw.agentTrusted);
  if (trusted.length) rules.trusted = trusted;
  if (agentTrusted.length) rules.agentTrusted = agentTrusted;
  return rules;
}

/** True when a sensitive word appears as a whole word, so "login-service" matches "login" but "author" does not match "auth". */
export function isSensitive(area: string, rules: Rules): boolean {
  const words = ` ${area.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  return rules.sensitive.some((s) => words.includes(` ${s.replace(/[^a-z0-9]+/g, ' ').trim()} `));
}
