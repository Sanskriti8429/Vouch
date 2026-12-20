import { describe, expect, it } from 'vitest';
import { retryDelayMs } from '../src/engine/retry';

describe('retryDelayMs', () => {
  it('retries busy and unavailable answers, a limited number of times', () => {
    for (const status of [429, 502, 503, 504]) expect(retryDelayMs(status, null, 0)).not.toBeNull();
    expect(retryDelayMs(429, null, 2)).toBeNull();
  });

  it('does not retry other answers', () => {
    for (const status of [200, 400, 401, 403, 404, 500]) expect(retryDelayMs(status, null, 0)).toBeNull();
  });

  it('waits longer each time, and obeys Retry-After up to a limit', () => {
    expect(retryDelayMs(429, null, 1)!).toBeGreaterThan(retryDelayMs(429, null, 0)!);
    expect(retryDelayMs(429, '2', 0)).toBe(2000);
    expect(retryDelayMs(429, '60', 0)).toBe(3000);
    expect(retryDelayMs(429, 'soon', 0)).toBe(300);
  });
});
