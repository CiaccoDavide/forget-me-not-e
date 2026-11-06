import { dueHasTime, dueIsoToDate } from "../tasks/parse";
import { isRecurrenceFreq } from "../tasks/types";
import type { RecurrenceFreq } from "../tasks/types";
import type { EventItem } from "./types";

/**
 * `@event(YYYY-MM-DD[ HH:MM][ every:day|week|month][ title])`
 */
export const EVENT_RE =
  /@event\((\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?)(?:\s+every:(day|week|month))?(?:\s+([^)]*?))?\)/i;

export function parseEventMatch(
  match: RegExpExecArray,
): { startIso: string; title: string; recurrence: RecurrenceFreq | null } | null {
  const startIso = match[1].replace("T", " ").trim();
  if (!dueIsoToDate(startIso)) return null;
  const rawEvery = match[2]?.toLowerCase();
  const recurrence =
    rawEvery && isRecurrenceFreq(rawEvery) ? rawEvery : null;
  const title = (match[3] ?? "").trim();
  return { startIso, title, recurrence };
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
): string {
  const every = recurrence ? ` every:${recurrence}` : "";
  const t = title?.trim();
  return t
    ? `@event(${startIso}${every} ${t})`
    : `@event(${startIso}${every})`;
}

/** Insert or replace `@event(...)` on the given line. */
export function setEventOnLine(
  markdown: string,
  lineIndex: number,
  startIso: string | null,
  title?: string | null,
  recurrence?: RecurrenceFreq | null,
): string {
  const lines = markdown.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  let line = lines[lineIndex];
  line = line
    .replace(new RegExp(EVENT_RE.source, "gi"), "")
    .replace(/\s{2,}/g, " ")
    .trimEnd();
  if (startIso) {
    const marker = composeEventMarker(startIso, title, recurrence);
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

export function formatEventLabel(event: EventItem): string {
  const title = event.title.trim() || "Event";
  return `${title} · ${event.startIso}`;
}
