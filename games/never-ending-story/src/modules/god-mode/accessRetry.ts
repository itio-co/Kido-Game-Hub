/** Retry policy for GET /me, kept free of API imports so unit tests can load this file directly. */

/** Waits before the 2nd and 3rd attempt: a failed probe is retried at once-ish, not on the next focus or Settings open. */
export const PROBE_RETRY_MS: readonly number[] = [300, 900];

/**
 * Run `probe` and retry only while it answers `{ kind: 'error' }` (network or 5xx).
 * An ok or denied (401/403) answer is final: the server has spoken.
 */
export async function probeWithRetry<T extends { kind: string }>(
  probe: () => Promise<T>,
  waits: readonly number[] = PROBE_RETRY_MS,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<T> {
  let result = await probe();
  for (const ms of waits) {
    if (result.kind !== 'error') return result;
    await wait(ms);
    result = await probe();
  }
  return result;
}
