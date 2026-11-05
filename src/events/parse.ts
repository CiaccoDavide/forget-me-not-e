import { dueHasTime, dueIsoToDate } from "../tasks/parse";
import type { EventItem } from "./types";

/**
 * `@event(YYYY-MM-DD)` / `@event(YYYY-MM-DD HH:MM)` with optional title after
 * the datetime: `@event(2026-11-06 14:30 Standup)`.
 */
export const EVENT_RE =
  /@event\((\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?)(?:\s+([^)]*?))?\)/i;

export function parseEventMatch(
  match: RegExpExecArray,
): { startIso: string; title: string } | null {
  const startIso = match[1].replace("T", " ").trim();
  if (!dueIsoToDate(startIso)) return null;
  const title = (match[2] ?? "").trim();
  return { startIso, title };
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
        notePath,
      });
    }
  }
  return events;
}

export function composeEventMarker(
  startIso: string,
  title?: string | null,
): string {
  const t = title?.trim();
  return t ? `@event(${startIso} ${t})` : `@event(${startIso})`;
}

/** Insert or replace `@event(...)` on the given line. */
export function setEventOnLine(
  markdown: string,
  lineIndex: number,
  startIso: string | null,
  title?: string | null,
): string {
  const lines = markdown.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  let line = lines[lineIndex];
  line = line.replace(new RegExp(EVENT_RE.source, "gi"), "").replace(/\s{2,}/g, " ").trimEnd();
  if (startIso) {
    const marker = composeEventMarker(startIso, title);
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
  const time = eventHasTime(event) ? event.startIso.slice(-5) : event.startIso;
  if (event.title) return `${time} · ${event.title}`;
  return time;
}
