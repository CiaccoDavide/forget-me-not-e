import type { RecurrenceFreq, TaskItem } from "./types";

export function dueIsoToDateLocal(iso: string): Date | null {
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

function formatDueParts(
  y: number,
  mo: number,
  d: number,
  hh: number | null,
  mm: number | null,
): string {
  const date = `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  if (hh == null || mm == null) return date;
  return `${date} ${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function partsFromIso(iso: string): {
  y: number;
  mo: number;
  d: number;
  hh: number | null;
  mm: number | null;
} | null {
  const trimmed = iso.trim().replace("T", " ");
  const m = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?$/,
  );
  if (!m) return null;
  return {
    y: Number(m[1]),
    mo: Number(m[2]),
    d: Number(m[3]),
    hh: m[4] != null ? Number(m[4]) : null,
    mm: m[5] != null ? Number(m[5]) : null,
  };
}

/** Advance exactly one period from `dueIso`. */
export function nextOccurrenceOnce(
  dueIso: string,
  freq: RecurrenceFreq,
): string | null {
  const parts = partsFromIso(dueIso);
  if (!parts) return null;
  const base = new Date(
    parts.y,
    parts.mo - 1,
    parts.d,
    parts.hh ?? 0,
    parts.mm ?? 0,
    0,
    0,
  );
  if (Number.isNaN(base.getTime())) return null;

  if (freq === "day") {
    base.setDate(base.getDate() + 1);
  } else if (freq === "week") {
    base.setDate(base.getDate() + 7);
  } else {
    const day = base.getDate();
    base.setMonth(base.getMonth() + 1);
    if (base.getDate() !== day) base.setDate(0);
  }

  return formatDueParts(
    base.getFullYear(),
    base.getMonth() + 1,
    base.getDate(),
    parts.hh,
    parts.mm,
  );
}

/**
 * Next due after completion / for reminders: one step forward, then keep
 * advancing while the occurrence is still before `from` (date-only uses
 * start of that calendar day).
 */
export function nextOccurrence(
  dueIso: string,
  freq: RecurrenceFreq,
  from = new Date(),
): string | null {
  let iso = nextOccurrenceOnce(dueIso, freq);
  if (!iso) return null;
  for (let i = 0; i < 400; i += 1) {
    const d = dueIsoToDateLocal(iso);
    if (!d) return null;
    const parts = partsFromIso(iso);
    const threshold =
      parts?.hh != null
        ? from
        : new Date(from.getFullYear(), from.getMonth(), from.getDate());
    if (d.getTime() >= threshold.getTime()) return iso;
    const advanced = nextOccurrenceOnce(iso, freq);
    if (!advanced) return null;
    iso = advanced;
  }
  return iso;
}

export function recurrenceLabel(freq: RecurrenceFreq | null | undefined): string {
  if (freq === "day") return "Daily";
  if (freq === "week") return "Weekly";
  if (freq === "month") return "Monthly";
  return "";
}

/** Expand a task into dated occurrences within `[rangeStart, rangeEnd]`. */
export function expandInRange(
  task: TaskItem,
  rangeStart: Date,
  rangeEnd: Date,
): TaskItem[] {
  if (task.checked || !task.dueIso || !task.due) return [];
  if (!task.recurrence) {
    if (task.due.getTime() < rangeStart.getTime()) return [];
    if (task.due.getTime() > rangeEnd.getTime()) return [];
    return [task];
  }

  // Fast-forward past occurrences before the visible window.
  let iso = task.dueIso;
  for (let i = 0; i < 400; i += 1) {
    const d = dueIsoToDateLocal(iso);
    if (!d) return [];
    if (d.getTime() >= rangeStart.getTime()) break;
    const next = nextOccurrenceOnce(iso, task.recurrence);
    if (!next) return [];
    iso = next;
  }

  const out: TaskItem[] = [];
  for (let i = 0; i < 400; i += 1) {
    const d = dueIsoToDateLocal(iso);
    if (!d) break;
    if (d.getTime() > rangeEnd.getTime()) break;
    if (d.getTime() >= rangeStart.getTime()) {
      out.push({
        ...task,
        due: d,
        dueIso: iso,
      });
    }
    const next = nextOccurrenceOnce(iso, task.recurrence);
    if (!next) break;
    iso = next;
  }
  return out;
}

/** Expand open dated tasks for Upcoming (next `horizonDays` from today). */
export function expandForHorizon(
  tasks: TaskItem[],
  horizonDays = 14,
  now = new Date(),
): TaskItem[] {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(start);
  end.setDate(end.getDate() + horizonDays);
  end.setHours(23, 59, 59, 999);

  const out: TaskItem[] = [];
  for (const task of tasks) {
    if (task.checked) continue;

    // Waiting-only (no due, no defer): stay out of Upcoming.
    if (task.waitingFor && !task.dueIso && !task.deferIso) continue;

    if (task.dueIso) {
      if (!task.recurrence && task.due && task.due.getTime() < start.getTime()) {
        out.push(task);
        continue;
      }
      out.push(...expandInRange(task, start, end));
      continue;
    }

    // Defer-only: list when defer deadline is overdue or within horizon.
    if (task.deferIso && task.defer) {
      const deferAt = task.defer.getTime();
      if (deferAt <= end.getTime()) {
        out.push({
          ...task,
          // Surface using defer as the sort/display datetime when no @due.
          due: task.defer,
          dueIso: task.deferIso,
        });
      }
    }
  }
  return out.sort((a, b) => {
    const at = a.due?.getTime() ?? Number.POSITIVE_INFINITY;
    const bt = b.due?.getTime() ?? Number.POSITIVE_INFINITY;
    if (at !== bt) return at - bt;
    return (a.notePath ?? "").localeCompare(b.notePath ?? "");
  });
}
