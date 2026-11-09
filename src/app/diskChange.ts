/**
 * What to do when the open note changed on disk (#46).
 *
 * Decided by content instead of a "ignore for 1 s after saving" window:
 * our own write echoes match `lastWritten` and are ignored, while a real
 * external change (git pull, another editor) is never hidden.
 */
export type DiskChangeAction = "ignore" | "reload" | "conflict";

export function diskChangeAction(input: {
  dirty: boolean;
  editorText: string;
  diskText: string;
  /** Last text this app wrote to the note, if any. */
  lastWritten: string | undefined;
}): DiskChangeAction {
  const { dirty, editorText, diskText, lastWritten } = input;
  if (diskText === editorText) return "ignore";
  if (lastWritten !== undefined && diskText === lastWritten) return "ignore";
  return dirty ? "conflict" : "reload";
}

/** Union of changed paths across a debounce window. */
export function mergeChangedPaths(seen: Set<string>, next: readonly string[]): Set<string> {
  const out = new Set(seen);
  for (const p of next) out.add(p);
  return out;
}
