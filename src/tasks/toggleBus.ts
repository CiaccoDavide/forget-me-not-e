/**
 * Toggle a checklist task in any note from a preview surface (#109).
 * The workspace shell listens and does the write, so it can flush pending
 * edits first and reload the open note.
 */
export const TOGGLE_TASK_EVENT = "fmn:toggle-task-at";

export type ToggleTaskDetail = {
  path: string;
  lineIndex: number;
  /** The task line as last indexed, to find it again if lines moved. */
  line: string;
};

export function requestToggleTask(detail: ToggleTaskDetail): void {
  window.dispatchEvent(new CustomEvent<ToggleTaskDetail>(TOGGLE_TASK_EVENT, { detail }));
}

/** Where the task line is now: same index if unchanged, else by content. */
export function locateTaskLine(markdown: string, detail: ToggleTaskDetail): number {
  const lines = markdown.split("\n");
  if (lines[detail.lineIndex] === detail.line) return detail.lineIndex;
  return lines.indexOf(detail.line);
}
