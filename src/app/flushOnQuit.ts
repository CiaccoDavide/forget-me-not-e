/**
 * Flush pending saves before the app quits (#40).
 *
 * The backend (`src-tauri/src/quit.rs`) holds every quit path (tray Quit, ⌘Q,
 * closing the window), emits `app-flush-request`, and waits for
 * `app_flush_done` (or a short timeout) before exiting. The Workspace
 * registers a handler that saves the open note; with no vault open nothing is
 * registered and we ack immediately.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

type FlushHandler = () => Promise<void>;

export function createFlushRegistry(ack: () => Promise<void>) {
  let handler: FlushHandler | null = null;
  return {
    /** Register the active flush handler; returns an unregister function. */
    register(fn: FlushHandler) {
      handler = fn;
      return () => {
        if (handler === fn) handler = null;
      };
    },
    /** Save pending edits now (no quit ack); never throws. */
    async flush() {
      try {
        await handler?.();
      } catch (err) {
        console.error("flush failed", err);
      }
    },
    /** Run the handler (if any), then always ack so quit is never stuck. */
    async handleRequest() {
      try {
        await this.flush();
      } finally {
        await ack();
      }
    },
  };
}

const registry = createFlushRegistry(async () => {
  try {
    await invoke("app_flush_done");
  } catch {
    /* not running in Tauri */
  }
});

export const registerQuitFlush = registry.register;

/** Save any pending edit right away (e.g. before showing a crash screen, #49). */
export const flushPendingSaves = () => registry.flush();

/** Start listening for the backend's flush request; returns a stop function. */
export async function startQuitFlushListener(): Promise<() => void> {
  return listen("app-flush-request", () => {
    void registry.handleRequest();
  });
}
