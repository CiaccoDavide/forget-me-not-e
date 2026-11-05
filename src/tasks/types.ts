export type DueUrgency = "overdue" | "soon" | "later";

export type TaskItem = {
  /** Index among GFM task lines in document order (0-based). */
  taskIndex: number;
  /** 0-based line index in the markdown source. */
  lineIndex: number;
  checked: boolean;
  /** Full line text without trailing newline. */
  line: string;
  /** Task body with marker stripped; may still include @due(...). */
  text: string;
  /** Display text with @due(...) removed. */
  label: string;
  due: Date | null;
  dueIso: string | null;
  notePath?: string;
};
