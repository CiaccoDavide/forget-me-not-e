import type { EventItem } from "./types";

/** Find events by title (exact or contains, case-insensitive) and optional day. */
export function findCalendarEvents(
  events: EventItem[],
  title: string,
  date?: string | null,
): EventItem[] {
  const needle = title.trim().toLowerCase();
  if (!needle) return [];
  const day = date?.trim() || null;
  return events.filter((ev) => {
    const t = (ev.title || "").trim().toLowerCase();
    if (!t) return false;
    if (t !== needle && !t.includes(needle) && !needle.includes(t)) {
      return false;
    }
    if (day && ev.startIso.slice(0, 10) !== day) return false;
    return true;
  });
}

/** Prefer exact title match when multiple contains-matches exist. */
export function preferExactTitle(
  matches: EventItem[],
  title: string,
): EventItem[] {
  const needle = title.trim().toLowerCase();
  const exact = matches.filter(
    (ev) => (ev.title || "").trim().toLowerCase() === needle,
  );
  return exact.length > 0 ? exact : matches;
}

/** Drop empty / checklist-only lines after stripping an @event marker. */
export function dropEmptyEventLine(markdown: string, lineIndex: number): string {
  const lines = markdown.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const trimmed = lines[lineIndex].trim();
  if (
    trimmed === "" ||
    trimmed === "-" ||
    trimmed === "*" ||
    /^[-*]\s+(\[[ xX]\]\s*)?$/.test(trimmed)
  ) {
    lines.splice(lineIndex, 1);
  }
  return lines.join("\n");
}
