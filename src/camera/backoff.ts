/**
 * Exponential backoff for failed analyses.
 *
 *   delay = min(maxMs, baseMs * 2^(failures - 1)) * jitter,  jitter in [0.8, 1.2]
 *
 * A server-provided retry time (e.g. from a 429 response) wins when it is longer.
 */
export type BackoffConfig = { baseMs: number; maxMs: number };

export function backoffDelay(
  failures: number,
  config: BackoffConfig,
  retryAfterMs?: number,
  random: () => number = Math.random,
): number {
  if (!Number.isFinite(failures) || failures <= 0) return 0;
  const exponent = Math.min(failures - 1, 30); // avoid overflow
  const raw = Math.min(config.maxMs, config.baseMs * Math.pow(2, exponent));
  const r = random();
  const jitter = 0.8 + 0.4 * (Number.isFinite(r) ? Math.min(1, Math.max(0, r)) : 0.5);
  const delay = Math.round(raw * jitter);
  if (retryAfterMs !== undefined && Number.isFinite(retryAfterMs) && retryAfterMs > delay) {
    return Math.round(retryAfterMs);
  }
  return delay;
}
