import { githubGetStatus, githubSync } from "./api";

export type AutoSyncStatus =
  | { kind: "idle" }
  | { kind: "scheduled" }
  | { kind: "syncing" }
  | { kind: "ok"; message: string }
  | { kind: "error"; message: string }
  | { kind: "skipped" };

type StatusListener = (status: AutoSyncStatus) => void;

const DEBOUNCE_MS = 3000;

let timer: number | null = null;
let inFlight = false;
let pendingAfterFlight = false;
let enabled = false;
let listener: StatusListener | null = null;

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
  emit({ kind: "syncing" });
  try {
    const result = await githubSync();
    emit({ kind: "ok", message: result.message || "Synced" });
  } catch (e) {
    emit({
      kind: "error",
      message: e instanceof Error ? e.message : String(e),
    });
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
  emit({ kind: "idle" });
}
