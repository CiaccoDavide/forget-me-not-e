/**
 * Offline retry for auto-sync (#32). The queue itself is git: local commits
 * not yet pushed. This only decides when to try the push again.
 */
export const SYNC_OFFLINE_PREFIX = "SYNC_OFFLINE:";

export function isSyncOfflineError(message: string): boolean {
  return message.includes(SYNC_OFFLINE_PREFIX);
}

/** First line after the prefix: the localized "offline" message. */
export function syncOfflineMessage(message: string): string {
  const i = message.indexOf(SYNC_OFFLINE_PREFIX);
  if (i < 0) return message;
  return message.slice(i + SYNC_OFFLINE_PREFIX.length).trim().split("\n")[0];
}

const SCHEDULE_MS = [30_000, 60_000, 120_000, 300_000];
const STEADY_MS = 900_000;

/** Delay before retry number `attempt` (1 = first retry after a failure). */
export function retryDelayMs(attempt: number): number {
  if (attempt < 1) return SCHEDULE_MS[0];
  return SCHEDULE_MS[attempt - 1] ?? STEADY_MS;
}

/** Counts consecutive offline failures; any other outcome resets it. */
export function createRetryPolicy() {
  let failures = 0;
  return {
    /** Record an offline failure; returns the delay before the next try. */
    offline(): number {
      failures += 1;
      return retryDelayMs(failures);
    },
    reset(): void {
      failures = 0;
    },
    get failures() {
      return failures;
    },
  };
}
