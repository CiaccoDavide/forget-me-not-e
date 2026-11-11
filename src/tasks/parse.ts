import { nextOccurrence } from "./recurrence";
import {
  formatRecurrenceToken,
  parseRecurrenceToken,
  type DueUrgency,
  type RecurrenceRule,
  type TaskItem,
} from "./types";

export const TASK_LINE_RE = /^(\s*[-*+]\s+)\[([ xX])\](\s+)(.*)$/;
/** Captures date/time and optional `every:…` inside `@due(...)` (#115). */
export const DUE_RE =
  /@due\((\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?)(?:\s+every:([^\s)]+))?\)/i;
/** `@waiting(Name)` — park without a fake due date. */
export const WAITING_RE = /@waiting\(([^)\n]+)\)/i;
/** `@defer(YYYY-MM-DD[ HH:MM])` — surface again on/after this instant. */
export const DEFER_RE =
  /@defer\((\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?)\)/i;

export function parseDueIso(text: string): string | null {
  const match = text.match(DUE_RE);
  if (!match) return null;
  return match[1].replace("T", " ");
}

export function parseRecurrence(text: string): RecurrenceRule | null {
  const match = text.match(DUE_RE);
  const raw = match?.[2];
  if (!raw) return null;
  return parseRecurrenceToken(raw);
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

export function parseWaitingFor(text: string): string | null {
  const match = text.match(WAITING_RE);
  const name = match?.[1]?.trim();
  return name ? name : null;
}

export function parseDeferIso(text: string): string | null {
  const match = text.match(DEFER_RE);
  if (!match) return null;
  return match[1].replace("T", " ");
}

export function parseDeferDate(text: string): Date | null {
  const iso = parseDeferIso(text);
  if (!iso) return null;
  return dueIsoToDate(iso);
}

/** Remove only `@due(...)` (preserve waiting/defer). */
export function stripDueOnly(text: string): string {
  return text.replace(DUE_RE, "").replace(/\s{2,}/g, " ").trim();
}

/** Display label: strip due, waiting, and defer markers. */
export function stripDueMarker(text: string): string {
  return text
    .replace(DUE_RE, "")
    .replace(WAITING_RE, "")
    .replace(DEFER_RE, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Alias for stripping all parking markers. */
export function stripTaskMarkers(text: string): string {
  return stripDueMarker(text);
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
  recurrence?: RecurrenceRule | string | null,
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
  if (recurrence) {
    const token =
      typeof recurrence === "string"
        ? recurrence
        : formatRecurrenceToken(recurrence);
    return `${base} every:${token}`;
  }
  return base;
}

/** Split a stored `@due` payload into datetime + recurrence. */
export function splitDuePayload(payload: string): {
  dueIso: string;
  recurrence: RecurrenceRule | null;
} | null {
  const trimmed = payload.trim().replace("T", " ");
  const m = trimmed.match(
    /^(\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2})?)(?:\s+every:([^\s]+))?$/i,
  );
  if (!m) return null;
  const dueIso = m[1]!;
  const recurrence = m[2] ? parseRecurrenceToken(m[2]) : null;
  return { dueIso, recurrence };
}

/**
 * Line numbers of task lines, skipping fenced code blocks (``` / ~~~) —
 * the preview doesn't render those as checkboxes, so task numbering must
 * skip them too or a click toggles the wrong line (#55).
 */
export function taskLineIndices(lines: readonly string[]): number[] {
  const out: number[] = [];
  let fence: { char: string; len: number } | null = null;
  for (let i = 0; i < lines.length; i += 1) {
    const f = lines[i].match(/^ {0,3}(`{3,}|~{3,})/);
    if (f) {
      const char = f[1][0];
      const len = f[1].length;
      if (!fence) fence = { char, len };
      else if (fence.char === char && len >= fence.len) fence = null;
      continue;
    }
    if (!fence && TASK_LINE_RE.test(lines[i])) out.push(i);
  }
  return out;
}

export function parseTasks(markdown: string, notePath?: string): TaskItem[] {
  const lines = markdown.split("\n");
  const tasks: TaskItem[] = [];
  let taskIndex = 0;

  for (const lineIndex of taskLineIndices(lines)) {
    const line = lines[lineIndex];
    const match = line.match(TASK_LINE_RE);
    if (!match) continue;

    const checked = match[2].toLowerCase() === "x";
    const text = match[4] ?? "";
    const dueIso = parseDueIso(text);
    const due = parseDueDate(text);
    const recurrence = parseRecurrence(text);
    const waitingFor = parseWaitingFor(text);
    const deferIso = parseDeferIso(text);
    const defer = parseDeferDate(text);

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
      waitingFor,
      deferIso,
      defer,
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
  const token = formatRecurrenceToken(recurrence);
  const nextBody = text.replace(DUE_RE, `@due(${nextIso} every:${token})`);
  return `${match[1]}[ ]${match[3]}${nextBody}`;
}

export function toggleTaskAt(markdown: string, taskIndex: number): string {
  const lines = markdown.split("\n");
  let seen = 0;

  for (const i of taskLineIndices(lines)) {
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
  for (const i of taskLineIndices(lines)) {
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
    nextBody = stripDueOnly(body);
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
  recurrence: RecurrenceRule | null,
): string {
  const lines = markdown.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const match = lines[lineIndex].match(TASK_LINE_RE);
  if (!match) return markdown;
  const body = match[4] ?? "";
  const dueIso = parseDueIso(body);
  if (!dueIso) return markdown;
  const payload = recurrence
    ? `${dueIso} every:${formatRecurrenceToken(recurrence)}`
    : dueIso;
  return setDueOnLine(markdown, lineIndex, payload);
}

/** Insert, replace, or remove `@waiting(...)` on a GFM task line. */
export function setWaitingOnLine(
  markdown: string,
  lineIndex: number,
  name: string | null,
): string {
  const lines = markdown.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const match = lines[lineIndex].match(TASK_LINE_RE);
  if (!match) return markdown;
  const body = match[4] ?? "";
  const cleaned = name?.trim() ?? "";
  let nextBody: string;
  if (!cleaned) {
    nextBody = body.replace(WAITING_RE, "").replace(/\s{2,}/g, " ").trim();
  } else if (WAITING_RE.test(body)) {
    nextBody = body.replace(WAITING_RE, `@waiting(${cleaned})`);
  } else {
    const trimmed = body.trimEnd();
    nextBody = trimmed
      ? `${trimmed} @waiting(${cleaned})`
      : `@waiting(${cleaned})`;
  }
  lines[lineIndex] = `${match[1]}[${match[2]}]${match[3]}${nextBody}`;
  return lines.join("\n");
}

/** Insert, replace, or remove `@defer(...)` on a GFM task line. */
export function setDeferOnLine(
  markdown: string,
  lineIndex: number,
  iso: string | null,
): string {
  const lines = markdown.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const match = lines[lineIndex].match(TASK_LINE_RE);
  if (!match) return markdown;
  const body = match[4] ?? "";
  const cleaned = iso?.trim().replace("T", " ") ?? "";
  let nextBody: string;
  if (!cleaned) {
    nextBody = body.replace(DEFER_RE, "").replace(/\s{2,}/g, " ").trim();
  } else if (DEFER_RE.test(body)) {
    nextBody = body.replace(DEFER_RE, `@defer(${cleaned})`);
  } else {
    const trimmed = body.trimEnd();
    nextBody = trimmed
      ? `${trimmed} @defer(${cleaned})`
      : `@defer(${cleaned})`;
  }
  lines[lineIndex] = `${match[1]}[${match[2]}]${match[3]}${nextBody}`;
  return lines.join("\n");
}
