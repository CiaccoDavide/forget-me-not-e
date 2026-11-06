export type DueUrgency = "overdue" | "soon" | "later";

export type RecurrenceFreq = "day" | "week" | "month";

export function isRecurrenceFreq(value: string): value is RecurrenceFreq {
  return value === "day" || value === "week" || value === "month";
}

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
  /** Datetime only (`YYYY-MM-DD` or `YYYY-MM-DD HH:MM`), no recurrence. */
  dueIso: string | null;
  /** Local recurrence shorthand from `@due(... every:day|week|month)`. */
  recurrence: RecurrenceFreq | null;
  /** `@waiting(Name)` person/thing parked for. */
  waitingFor: string | null;
  /** `@defer(YYYY-MM-DD[ HH:MM])` park-until datetime. */
  deferIso: string | null;
  defer: Date | null;
  notePath?: string;
};
