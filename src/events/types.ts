import type { RecurrenceFreq } from "../tasks/types";

export type EventItem = {
  /** 0-based line index in the markdown source. */
  lineIndex: number;
  /** Full matched `@event(...)` including parens content. */
  raw: string;
  /** Normalized `YYYY-MM-DD` or `YYYY-MM-DD HH:MM`. */
  startIso: string;
  /**
   * Optional end clock `HH:MM` on the same day
   * (`@event(YYYY-MM-DD HH:MM-HH:MM …)`).
   */
  endTime?: string | null;
  /** Optional title after the datetime. */
  title: string;
  recurrence: RecurrenceFreq | null;
  notePath?: string;
};
