import { githubGetStatus, githubSync } from "./api";
import { createRetryPolicy, isSyncOfflineError, syncOfflineMessage } from "./retry";

export type AutoSyncStatus =
  | { kind: "idle" }
  | { kind: "scheduled" }
  | { kind: "syncing" }
  | { kind: "ok"; message: string }
  | { kind: "error"; message: string }
  /** Remote unreachable (#32): `ahead` local commits wait; retry at `nextRetryAt` (ms epoch). */
  | { kind: "offline"; message: string; ahead: number; nextRetryAt: number }
  | { kind: "skipped" };

type StatusListener = (status: AutoSyncStatus) => void;

const DEBOUNCE_MS = 3000;

let timer: number | null = null;
let inFlight = false;
let pendingAfterFlight = false;
let enabled = false;
let listener: StatusListener | null = null;
let retryTimer: number | null = null;
let offline = false;
const retry = createRetryPolicy();

function clearRetry() {
  if (retryTimer !== null) {
    window.clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function emit(status: AutoSyncStatus) {
  listener?.(status);
}

async function runSync(): Promise<void> {
  if (!enabled) return;

  try {
    const status = await githubGetStatus();
    if (!status.loggedIn || !status.remote) {
      emit({ kind: "skipped" });
      return;
    }
  } catch {
    emit({ kind: "skipped" });
    return;
  }

  inFlight = true;
  clearRetry();
  emit({ kind: "syncing" });
  try {
    const result = await githubSync();
    offline = false;
    retry.reset();
    emit({ kind: "ok", message: result.message || "Synced" });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (isSyncOfflineError(message)) {
      // Edits are committed locally; push again later (only while enabled).
      offline = true;
      const delay = retry.offline();
      const ahead = await githubGetStatus()
        .then((s) => s.ahead ?? 0)
        .catch(() => 0);
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        void runSync();
      }, delay);
      emit({ kind: "offline", message: syncOfflineMessage(message), ahead, nextRetryAt: Date.now() + delay });
    } else {
      offline = false;
      retry.reset();
      emit({ kind: "error", message });
    }
  } finally {
    inFlight = false;
    if (pendingAfterFlight && enabled) {
      pendingAfterFlight = false;
      void runSync();
    }
  }
}

export function setAutoSyncEnabled(value: boolean) {
  enabled = value;
  if (!value) {
    cancelAutoSync();
  }
}

/** A manual Sync succeeded: the queue is empty, drop any pending retry. */
export function noteManualSyncOk() {
  if (!offline) return;
  clearRetry();
  offline = false;
  retry.reset();
  emit({ kind: "idle" });
}

/** Connection is back (or the window regained focus): retry a waiting push now. */
export function retryOfflineNow() {
  if (!enabled || !offline || inFlight) return;
  clearRetry();
  void runSync();
}

if (typeof window !== "undefined") {
  window.addEventListener("online", retryOfflineNow);
  window.addEventListener("focus", retryOfflineNow);
}

export function setAutoSyncListener(fn: StatusListener | null) {
  listener = fn;
}

/** Schedule a coalesced GitHub sync after a successful note save. */
export function scheduleAutoSync() {
  if (!enabled) return;

  if (inFlight) {
    pendingAfterFlight = true;
    return;
  }

  if (timer !== null) window.clearTimeout(timer);
  emit({ kind: "scheduled" });
  timer = window.setTimeout(() => {
    timer = null;
    void runSync();
  }, DEBOUNCE_MS);
}

export function cancelAutoSync() {
  if (timer !== null) {
    window.clearTimeout(timer);
    timer = null;
  }
  pendingAfterFlight = false;
  clearRetry();
  offline = false;
  retry.reset();
  emit({ kind: "idle" });
}
