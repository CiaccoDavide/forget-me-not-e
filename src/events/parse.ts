import { dueHasTime, dueIsoToDate } from "../tasks/parse";
import { isRecurrenceFreq } from "../tasks/types";
import type { RecurrenceFreq } from "../tasks/types";
import type { EventItem } from "./types";

/**
 * `@event(YYYY-MM-DD[ HH:MM[-HH:MM]][ every:day|week|month][ title])`
 *
 * Groups: 1 date, 2 start time, 3 end time, 4 every, 5 title.
 */
export const EVENT_RE =
  /@event\((\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?:-(\d{2}:\d{2}))?)?(?:\s+every:(day|week|month))?(?:\s+([^)]*?))?\)/i;

const TIME_RE = /^(\d{2}):(\d{2})$/;

export function normalizeClock(value: string | null | undefined): string | null {
  const raw = value?.trim() ?? "";
  if (!TIME_RE.test(raw)) return null;
  const [hh, mm] = raw.split(":");
  const h = Number(hh);
  const m = Number(mm);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function clockToMinutes(clock: string): number | null {
  const n = normalizeClock(clock);
  if (!n) return null;
  const [hh, mm] = n.split(":").map(Number);
  return hh * 60 + mm;
}

export function minutesToClock(total: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(total)));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function parseEventMatch(
  match: RegExpExecArray,
): {
  startIso: string;
  endTime: string | null;
  title: string;
  recurrence: RecurrenceFreq | null;
} | null {
  const date = match[1]?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !dueIsoToDate(date)) return null;
  const startClock = normalizeClock(match[2]);
  const endClock = normalizeClock(match[3]);
  const startIso = startClock ? `${date} ${startClock}` : date;
  if (!dueIsoToDate(startIso)) return null;
  let endTime: string | null = null;
  if (startClock && endClock) {
    const startM = clockToMinutes(startClock);
    const endM = clockToMinutes(endClock);
    if (startM != null && endM != null && endM > startM) endTime = endClock;
  }
  const rawEvery = match[4]?.toLowerCase();
  const recurrence =
    rawEvery && isRecurrenceFreq(rawEvery) ? rawEvery : null;
  const title = (match[5] ?? "").trim();
  return { startIso, endTime, title, recurrence };
}

export function parseEvents(markdown: string, notePath?: string): EventItem[] {
  const events: EventItem[] = [];
  const lines = markdown.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const re = new RegExp(EVENT_RE.source, "gi");
    let match: RegExpExecArray | null;
    while ((match = re.exec(line))) {
      const parsed = parseEventMatch(match);
      if (!parsed) continue;
      events.push({
        lineIndex: i,
        raw: match[0],
        startIso: parsed.startIso,
        endTime: parsed.endTime,
        title: parsed.title,
        recurrence: parsed.recurrence,
        notePath,
      });
    }
  }
  return events;
}

export function composeEventMarker(
  startIso: string,
  title?: string | null,
  recurrence?: RecurrenceFreq | null,
  endTime?: string | null,
): string {
  const every = recurrence ? ` every:${recurrence}` : "";
  const t = title?.trim();
  const end = normalizeClock(endTime);
  let when = startIso.trim().replace("T", " ");
  if (end && dueHasTime(when)) {
    const startClock = when.slice(-5);
    const startM = clockToMinutes(startClock);
    const endM = clockToMinutes(end);
    if (startM != null && endM != null && endM > startM) {
      when = `${when.slice(0, 10)} ${startClock}-${end}`;
    }
  }
  return t ? `@event(${when}${every} ${t})` : `@event(${when}${every})`;
}

/** Insert or replace `@event(...)` on the given line. */
export function setEventOnLine(
  markdown: string,
  lineIndex: number,
  startIso: string | null,
  title?: string | null,
  recurrence?: RecurrenceFreq | null,
  endTime?: string | null,
): string {
  const lines = markdown.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  let line = lines[lineIndex];
  line = line
    .replace(new RegExp(EVENT_RE.source, "gi"), "")
    .replace(/\s{2,}/g, " ")
    .trimEnd();
  if (startIso) {
    const marker = composeEventMarker(startIso, title, recurrence, endTime);
    line = line.trimEnd() ? `${line.trimEnd()} ${marker}` : marker;
  }
  lines[lineIndex] = line;
  return lines.join("\n");
}

export function eventDayKey(event: EventItem): string {
  return event.startIso.slice(0, 10);
}

export function eventHasTime(event: EventItem): boolean {
  return dueHasTime(event.startIso);
}

export function eventHour(event: EventItem): number | null {
  if (!eventHasTime(event)) return null;
  const m = event.startIso.match(/(\d{2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]);
}

/** Resolved end clock; falls back to +60m when timed without end. */
export function eventEndClock(event: EventItem): string | null {
  if (!eventHasTime(event)) return null;
  if (event.endTime && normalizeClock(event.endTime)) {
    return normalizeClock(event.endTime);
  }
  const start = event.startIso.match(/(\d{2}:\d{2})$/)?.[1];
  if (!start) return null;
  const mins = clockToMinutes(start);
  if (mins == null) return null;
  return minutesToClock(Math.min(mins + 60, 24 * 60 - 1));
}

export function formatEventLabel(event: EventItem): string {
  const title = event.title.trim() || "Event";
  if (eventHasTime(event) && event.endTime) {
    const start = event.startIso.slice(-5);
    return `${title} · ${event.startIso.slice(0, 10)} ${start}–${event.endTime}`;
  }
  return `${title} · ${event.startIso}`;
}

export function eventEndIso(event: EventItem): string | null {
  const end = eventEndClock(event);
  if (!end) return null;
  return `${eventDayKey(event)} ${end}`;
}
