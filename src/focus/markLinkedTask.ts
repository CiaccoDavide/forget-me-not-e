import { setFocusOnLine } from "./parse";
import { TASK_LINE_RE, toggleTaskAtCursorLine } from "../tasks/parse";

/** True when the line is an unchecked GFM task. */
export function isOpenTaskLine(
  markdown: string,
  lineIndex: number,
): boolean {
  const lines = markdown.split("\n");
  const line = lines[lineIndex];
  if (!line) return false;
  const match = line.match(TASK_LINE_RE);
  if (!match) return false;
  return match[2].toLowerCase() !== "x";
}

/**
 * Mark the linked checklist done and append `@focus(Nm)` for the session.
 * Returns null when the line is no longer an open task.
 */
export function markLinkedTaskDone(
  markdown: string,
  lineIndex: number,
  elapsedMs: number,
): string | null {
  if (!isOpenTaskLine(markdown, lineIndex)) return null;
  const toggled = toggleTaskAtCursorLine(markdown, lineIndex);
  const minutes = Math.max(1, Math.round(elapsedMs / 60_000));
  return setFocusOnLine(toggled, lineIndex, minutes);
}
