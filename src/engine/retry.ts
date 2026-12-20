const RETRYABLE = [429, 502, 503, 504];
export const MAX_RETRIES = 2;
const MAX_WAIT_MS = 3000;

/** How long to wait before trying a Jira request again, or null when it should not be retried. */
export function retryDelayMs(status: number, retryAfter: string | null | undefined, attempt: number): number | null {
  if (!RETRYABLE.includes(status) || attempt >= MAX_RETRIES) return null;
  const seconds = Number(retryAfter);
  if (retryAfter && Number.isFinite(seconds) && seconds >= 0) return Math.min(MAX_WAIT_MS, seconds * 1000);
  return Math.min(MAX_WAIT_MS, 300 * 2 ** attempt);
}
