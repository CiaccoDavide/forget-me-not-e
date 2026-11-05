import type { DueUrgency, TaskItem } from "./types";

export const TASK_LINE_RE = /^(\s*[-*+]\s+)\[([ xX])\](\s+)(.*)$/;
export const DUE_RE = /@due\((\d{4}-\d{2}-\d{2})\)/i;

export function parseDueIso(text: string): string | null {
  const match = text.match(DUE_RE);
  return match ? match[1] : null;
}

export function parseDueDate(text: string): Date | null {
  const iso = parseDueIso(text);
  if (!iso) return null;
  // Local midnight for the calendar day
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function stripDueMarker(text: string): string {
  return text.replace(DUE_RE, "").replace(/\s{2,}/g, " ").trim();
}

export function endOfDueDay(due: Date): Date {
  return new Date(due.getFullYear(), due.getMonth(), due.getDate(), 23, 59, 59, 999);
}

export function isOverdue(due: Date, now = new Date()): boolean {
  return endOfDueDay(due).getTime() < now.getTime();
}

export function isDueSoon(due: Date, hours = 24, now = new Date()): boolean {
  if (isOverdue(due, now)) return false;
  const remaining = endOfDueDay(due).getTime() - now.getTime();
  return remaining <= hours * 60 * 60 * 1000;
}

export function dueUrgency(due: Date | null, now = new Date()): DueUrgency | null {
  if (!due) return null;
  if (isOverdue(due, now)) return "overdue";
  if (isDueSoon(due, 24, now)) return "soon";
  return "later";
}

export function formatDueLabel(iso: string, urgency: DueUrgency | null): string {
  if (urgency === "overdue") return `Overdue ${iso}`;
  if (urgency === "soon") return `Due ${iso}`;
  return iso;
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

    tasks.push({
      taskIndex,
      lineIndex,
      checked,
      line,
      text,
      label: stripDueMarker(text),
      due,
      dueIso,
      notePath,
    });
    taskIndex += 1;
  }

  return tasks;
}

export function toggleTaskAt(markdown: string, taskIndex: number): string {
  const lines = markdown.split("\n");
  let seen = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(TASK_LINE_RE);
    if (!match) continue;
    if (seen === taskIndex) {
      const next = match[2].toLowerCase() === "x" ? " " : "x";
      lines[i] = `${match[1]}[${next}]${match[3]}${match[4] ?? ""}`;
      return lines.join("\n");
    }
    seen += 1;
  }

  return markdown;
}

export function toggleTaskAtCursorLine(markdown: string, lineIndex: number): string {
  const lines = markdown.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const match = lines[lineIndex].match(TASK_LINE_RE);
  if (!match) return markdown;
  const next = match[2].toLowerCase() === "x" ? " " : "x";
  lines[lineIndex] = `${match[1]}[${next}]${match[3]}${match[4] ?? ""}`;
  return lines.join("\n");
}

export function taskIndexAtLine(markdown: string, lineIndex: number): number | null {
  const lines = markdown.split("\n");
  let seen = 0;
  for (let i = 0; i < lines.length; i += 1) {
    if (!TASK_LINE_RE.test(lines[i])) continue;
    if (i === lineIndex) return seen;
    seen += 1;
  }
  return null;
}

/** Insert, replace, or remove `@due(YYYY-MM-DD)` on a GFM task line. */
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
