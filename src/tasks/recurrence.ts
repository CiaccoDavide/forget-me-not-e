import {
  formatRecurrenceToken,
  type RecurrenceRule,
  type TaskItem,
  type WeekdayCode,
  WEEKDAY_CODES,
} from "./types";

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

/** JS getDay(): 0=Sun … 6=Sat → our WeekdayCode. */
export function weekdayCodeFromDate(d: Date): WeekdayCode {
  return WEEKDAY_CODES[(d.getDay() + 6) % 7]!;
}

function addMonthsClamped(base: Date, months: number): Date {
  const day = base.getDate();
  const next = new Date(base);
  next.setMonth(next.getMonth() + months);
  if (next.getDate() !== day) next.setDate(0);
  return next;
}

function addYearsClamped(base: Date, years: number): Date {
  const y = base.getFullYear() + years;
  const mo = base.getMonth();
  const day = base.getDate();
  // Feb 29 → Feb 28 in non-leap years
  const next = new Date(y, mo, 1, base.getHours(), base.getMinutes(), 0, 0);
  const dim = new Date(y, mo + 1, 0).getDate();
  next.setDate(Math.min(day, dim));
  return next;
}

function nextMatchingWeekday(
  after: Date,
  weekdays: WeekdayCode[],
): Date | null {
  if (!weekdays.length) return null;
  const set = new Set(weekdays);
  const cursor = new Date(after);
  cursor.setDate(cursor.getDate() + 1);
  for (let i = 0; i < 14; i += 1) {
    if (set.has(weekdayCodeFromDate(cursor))) return new Date(cursor);
    cursor.setDate(cursor.getDate() + 1);
  }
  return null;
}

/** Advance exactly one period from `dueIso`. */
export function nextOccurrenceOnce(
  dueIso: string,
  rule: RecurrenceRule,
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

  let next: Date;
  if (rule.weekdays?.length) {
    const hit = nextMatchingWeekday(base, rule.weekdays);
    if (!hit) return null;
    next = hit;
  } else if (rule.unit === "day") {
    next = new Date(base);
    next.setDate(next.getDate() + rule.interval);
  } else if (rule.unit === "week") {
    next = new Date(base);
    next.setDate(next.getDate() + 7 * rule.interval);
  } else if (rule.unit === "month") {
    next = addMonthsClamped(base, rule.interval);
  } else {
    next = addYearsClamped(base, rule.interval);
  }

  return formatDueParts(
    next.getFullYear(),
    next.getMonth() + 1,
    next.getDate(),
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
  rule: RecurrenceRule,
  from = new Date(),
): string | null {
  let iso = nextOccurrenceOnce(dueIso, rule);
  if (!iso) return null;
  for (let i = 0; i < 800; i += 1) {
    const d = dueIsoToDateLocal(iso);
    if (!d) return null;
    const parts = partsFromIso(iso);
    const threshold =
      parts?.hh != null
        ? from
        : new Date(from.getFullYear(), from.getMonth(), from.getDate());
    if (d.getTime() >= threshold.getTime()) return iso;
    const advanced = nextOccurrenceOnce(iso, rule);
    if (!advanced) return null;
    iso = advanced;
  }
  return iso;
}

export function recurrenceLabel(
  rule: RecurrenceRule | null | undefined,
): string {
  if (!rule) return "";
  const token = formatRecurrenceToken(rule);
  if (token === "day") return "Daily";
  if (token === "week") return "Weekly";
  if (token === "month") return "Monthly";
  if (token === "year") return "Yearly";
  if (token === "weekday") return "Weekdays";
  return `Every ${token}`;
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

  let iso = task.dueIso;
  for (let i = 0; i < 800; i += 1) {
    const d = dueIsoToDateLocal(iso);
    if (!d) return [];
    if (d.getTime() >= rangeStart.getTime()) break;
    const next = nextOccurrenceOnce(iso, task.recurrence);
    if (!next) return [];
    iso = next;
  }

  const out: TaskItem[] = [];
  for (let i = 0; i < 800; i += 1) {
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

    if (task.waitingFor && !task.dueIso && !task.deferIso) continue;

    if (task.dueIso) {
      if (!task.recurrence && task.due && task.due.getTime() < start.getTime()) {
        out.push(task);
        continue;
      }
      out.push(...expandInRange(task, start, end));
      continue;
    }

    if (task.deferIso && task.defer) {
      const deferAt = task.defer.getTime();
      if (deferAt <= end.getTime()) {
        out.push({
          ...task,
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
