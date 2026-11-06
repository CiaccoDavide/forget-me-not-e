import { nextOccurrence } from "./recurrence";
import {
  isRecurrenceFreq,
  type DueUrgency,
  type RecurrenceFreq,
  type TaskItem,
} from "./types";

export const TASK_LINE_RE = /^(\s*[-*+]\s+)\[([ xX])\](\s+)(.*)$/;
/** Captures date/time and optional `every:day|week|month` inside `@due(...)`. */
export const DUE_RE =
  /@due\((\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?)(?:\s+every:(day|week|month))?\)/i;

export function parseDueIso(text: string): string | null {
  const match = text.match(DUE_RE);
  if (!match) return null;
  return match[1].replace("T", " ");
}

export function parseRecurrence(text: string): RecurrenceFreq | null {
  const match = text.match(DUE_RE);
  const raw = match?.[2]?.toLowerCase();
  if (!raw || !isRecurrenceFreq(raw)) return null;
  return raw;
}

/** True when `dueIso` includes a time component. */
export function dueHasTime(dueIso: string): boolean {
  return /\d{2}:\d{2}$/.test(dueIso.trim());
}

export function parseDueDate(text: string): Date | null {
  const iso = parseDueIso(text);
  if (!iso) return null;
  return dueIsoToDate(iso);
}

export function dueIsoToDate(iso: string): Date | null {
  const trimmed = iso.trim().replace("T", " ");
  const m = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?$/,
  );
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const hh = m[4] != null ? Number(m[4]) : 0;
  const mm = m[5] != null ? Number(m[5]) : 0;
  if (m[4] != null && (hh > 23 || mm > 59)) return null;
  const date = new Date(y, mo - 1, d, hh, mm, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Deadline used for overdue/soon: end of day if date-only, else exact time. */
export function dueDeadline(due: Date, dueIso?: string | null): Date {
  if (dueIso && dueHasTime(dueIso)) return due;
  return endOfDueDay(due);
}

export function stripDueMarker(text: string): string {
  return text.replace(DUE_RE, "").replace(/\s{2,}/g, " ").trim();
}

export function endOfDueDay(due: Date): Date {
  return new Date(
    due.getFullYear(),
    due.getMonth(),
    due.getDate(),
    23,
    59,
    59,
    999,
  );
}

export function isOverdue(
  due: Date,
  now = new Date(),
  dueIso?: string | null,
): boolean {
  return dueDeadline(due, dueIso).getTime() < now.getTime();
}

export function isDueSoon(
  due: Date,
  hours = 24,
  now = new Date(),
  dueIso?: string | null,
): boolean {
  if (isOverdue(due, now, dueIso)) return false;
  const remaining = dueDeadline(due, dueIso).getTime() - now.getTime();
  return remaining <= hours * 60 * 60 * 1000;
}

export function dueUrgency(
  due: Date | null,
  now = new Date(),
  dueIso?: string | null,
): DueUrgency | null {
  if (!due) return null;
  if (isOverdue(due, now, dueIso)) return "overdue";
  if (isDueSoon(due, 24, now, dueIso)) return "soon";
  return "later";
}

export function formatDueLabel(
  iso: string,
  urgency: DueUrgency | null,
): string {
  if (urgency === "overdue") return `Overdue ${iso}`;
  if (urgency === "soon") return `Due ${iso}`;
  return iso;
}

/** Build `@due` inner payload from date, optional time, optional recurrence. */
export function composeDueIso(
  datePart: string,
  timePart?: string | null,
  recurrence?: RecurrenceFreq | null,
): string | null {
  const d = datePart.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const t = timePart?.trim() ?? "";
  let base = d;
  if (t) {
    if (!/^\d{2}:\d{2}$/.test(t)) return null;
    const [hh, mm] = t.split(":").map(Number);
    if (hh > 23 || mm > 59) return null;
    base = `${d} ${t}`;
  }
  if (recurrence) return `${base} every:${recurrence}`;
  return base;
}

/** Split a stored `@due` payload into datetime + recurrence. */
export function splitDuePayload(payload: string): {
  dueIso: string;
  recurrence: RecurrenceFreq | null;
} | null {
  const trimmed = payload.trim().replace("T", " ");
  const m = trimmed.match(
    /^(\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2})?)(?:\s+every:(day|week|month))?$/i,
  );
  if (!m) return null;
  const dueIso = m[1];
  const raw = m[2]?.toLowerCase();
  const recurrence =
    raw && isRecurrenceFreq(raw) ? (raw as RecurrenceFreq) : null;
  return { dueIso, recurrence };
}

export function parseTasks(markdown: string, notePath?: string): TaskItem[] {
  const lines = markdown.split("\n");
  const tasks: TaskItem[] = [];
  let taskIndex = 0;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    const match = line.match(TASK_LINE_RE);
    if (!match) continue;

    const checked = match[2].toLowerCase() === "x";
    const text = match[4] ?? "";
    const dueIso = parseDueIso(text);
    const due = parseDueDate(text);
    const recurrence = parseRecurrence(text);

    tasks.push({
      taskIndex,
      lineIndex,
      checked,
      line,
      text,
      label: stripDueMarker(text),
      due,
      dueIso,
      recurrence,
      notePath,
    });
    taskIndex += 1;
  }

  return tasks;
}

function advanceRecurringLine(
  match: RegExpMatchArray,
  text: string,
): string | null {
  const recurrence = parseRecurrence(text);
  const dueIso = parseDueIso(text);
  if (!recurrence || !dueIso) return null;
  const nextIso = nextOccurrence(dueIso, recurrence);
  if (!nextIso) return null;
  const nextBody = text.replace(DUE_RE, `@due(${nextIso} every:${recurrence})`);
  return `${match[1]}[ ]${match[3]}${nextBody}`;
}

export function toggleTaskAt(markdown: string, taskIndex: number): string {
  const lines = markdown.split("\n");
  let seen = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(TASK_LINE_RE);
    if (!match) continue;
    if (seen === taskIndex) {
      const checked = match[2].toLowerCase() === "x";
      if (!checked) {
        const advanced = advanceRecurringLine(match, match[4] ?? "");
        if (advanced) {
          lines[i] = advanced;
          return lines.join("\n");
        }
      }
      const next = checked ? " " : "x";
      lines[i] = `${match[1]}[${next}]${match[3]}${match[4] ?? ""}`;
      return lines.join("\n");
    }
    seen += 1;
  }

  return markdown;
}

export function toggleTaskAtCursorLine(
  markdown: string,
  lineIndex: number,
): string {
  const lines = markdown.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const match = lines[lineIndex].match(TASK_LINE_RE);
  if (!match) return markdown;
  const checked = match[2].toLowerCase() === "x";
  if (!checked) {
    const advanced = advanceRecurringLine(match, match[4] ?? "");
    if (advanced) {
      lines[lineIndex] = advanced;
      return lines.join("\n");
    }
  }
  const next = checked ? " " : "x";
  lines[lineIndex] = `${match[1]}[${next}]${match[3]}${match[4] ?? ""}`;
  return lines.join("\n");
}

export function taskIndexAtLine(
  markdown: string,
  lineIndex: number,
): number | null {
  const lines = markdown.split("\n");
  let seen = 0;
  for (let i = 0; i < lines.length; i += 1) {
    if (!TASK_LINE_RE.test(lines[i])) continue;
    if (i === lineIndex) return seen;
    seen += 1;
  }
  return null;
}

/** Insert, replace, or remove `@due(...)` on a GFM task line. */
export function setDueOnLine(
  markdown: string,
  lineIndex: number,
  iso: string | null,
): string {
  const lines = markdown.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const match = lines[lineIndex].match(TASK_LINE_RE);
  if (!match) return markdown;
  const body = match[4] ?? "";
  let nextBody: string;
  if (iso == null || !iso.trim()) {
    nextBody = stripDueMarker(body);
  } else if (DUE_RE.test(body)) {
    nextBody = body.replace(DUE_RE, `@due(${iso})`);
  } else {
    const trimmed = body.trimEnd();
    nextBody = trimmed ? `${trimmed} @due(${iso})` : `@due(${iso})`;
  }
  lines[lineIndex] = `${match[1]}[${match[2]}]${match[3]}${nextBody}`;
  return lines.join("\n");
}

/** Preserve date/time; set or clear recurrence on the current task line. */
export function setRecurrenceOnLine(
  markdown: string,
  lineIndex: number,
  recurrence: RecurrenceFreq | null,
): string {
  const lines = markdown.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const match = lines[lineIndex].match(TASK_LINE_RE);
  if (!match) return markdown;
  const body = match[4] ?? "";
  const dueIso = parseDueIso(body);
  if (!dueIso) return markdown;
  const payload = recurrence ? `${dueIso} every:${recurrence}` : dueIso;
  return setDueOnLine(markdown, lineIndex, payload);
}
