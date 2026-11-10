/**
 * Run: npx --yes vite-node src/sync/retry.selftest.ts
 *
 * Offline retry schedule for auto-sync (#32).
 */
import { createRetryPolicy, isSyncOfflineError, retryDelayMs, syncOfflineMessage } from "./retry";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// Backoff: 30s, 1m, 2m, 5m, then every 15m.
const delays = [1, 2, 3, 4, 5, 9].map(retryDelayMs);
assert(JSON.stringify(delays) === JSON.stringify([30e3, 60e3, 120e3, 300e3, 900e3, 900e3]), `schedule ${delays}`);

// Consecutive offline failures back off; success or a manual sync resets.
const p = createRetryPolicy();
assert(p.offline() === 30e3 && p.offline() === 60e3 && p.offline() === 120e3, "backs off");
p.reset();
assert(p.failures === 0 && p.offline() === 30e3, "reset starts over at 30s");

// Error classification from the Rust prefix.
const raw = "SYNC_OFFLINE: Offline: changes are saved locally.\nfatal: Could not resolve host: github.com";
assert(isSyncOfflineError(raw), "offline prefix detected");
assert(!isSyncOfflineError("SYNC_CONFLICT: rebase"), "conflict is not offline");
assert(!isSyncOfflineError("Push failed: Authentication failed"), "auth is not offline");
assert(syncOfflineMessage(raw) === "Offline: changes are saved locally.", syncOfflineMessage(raw));

console.log("retry: ok");
