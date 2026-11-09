/**
 * Serializes note saves and decides when the editor may be marked clean.
 *
 * - Saves run one at a time, in call order, so writes never overlap (#39).
 * - Each save snapshots `{ path, text }` when it actually starts, not when it
 *   was requested, so a queued save always writes the latest editor text.
 * - `onSaved(snap, current)` reports whether the editor still shows exactly
 *   what was written. Only then may the caller clear `dirty`; anything typed
 *   during the write keeps the note dirty and gets saved by the next save.
 */

export type SaveSnapshot = { path: string; text: string };

export type EditorState = {
  path: string | null;
  text: string;
  dirty: boolean;
};

export type SaveCoordinatorDeps = {
  /** Current editor state; must reflect keystrokes synchronously. */
  read: () => EditorState;
  write: (path: string, text: string) => Promise<void>;
  /** Called after a successful write. `current` = editor still matches it. */
  onSaved: (snap: SaveSnapshot, current: boolean) => void;
};

export type SaveCoordinator = {
  /** Queue a save; resolves after it ran, rejects if its write failed. */
  save: () => Promise<void>;
};

export function createSaveCoordinator(deps: SaveCoordinatorDeps): SaveCoordinator {
  let chain: Promise<void> = Promise.resolve();

  const runOnce = async () => {
    const state = deps.read();
    if (!state.path || !state.dirty) return;
    const snap: SaveSnapshot = { path: state.path, text: state.text };
    await deps.write(snap.path, snap.text);
    const now = deps.read();
    deps.onSaved(snap, now.path === snap.path && now.text === snap.text);
  };

  return {
    save() {
      const run = chain.then(runOnce);
      // Keep the queue alive after a failure; the caller still sees the error.
      chain = run.catch(() => {});
      return run;
    },
  };
}
