/**
 * `@focus(25m)`, `@focus(25)`, `@focus(1h30m)`, `@focus(90s)`, `@focus(1h)`.
 * Returns total milliseconds, or null.
 */
export const FOCUS_RE = /@focus\(([^)]+)\)/i;

function parseDurationToken(raw: string): number | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, "");
  if (!text) return null;

  if (/^\d+$/.test(text)) {
    const n = Number(text);
    if (!Number.isFinite(n) || n < 1) return null;
    // bare number = minutes (legacy)
    return Math.min(12 * 3600_000, Math.max(1000, Math.round(n) * 60_000));
  }

  let ms = 0;
  const h = text.match(/(\d+)h/);
  const m = text.match(/(\d+)m/);
  const s = text.match(/(\d+)s/);
  if (!h && !m && !s) return null;
  if (h) ms += Number(h[1]) * 3600_000;
  if (m) ms += Number(m[1]) * 60_000;
  if (s) ms += Number(s[1]) * 1000;
  if (ms < 1000) return null;
  return Math.min(12 * 3600_000, ms);
}

/** Legacy: returns whole minutes for older callers. */
export function parseFocusMinutes(text: string): number | null {
  const ms = parseFocusMs(text);
  if (ms == null) return null;
  return Math.max(1, Math.round(ms / 60_000));
}

export function parseFocusMs(text: string): number | null {
  const match = text.match(FOCUS_RE);
  if (!match) return null;
  return parseDurationToken(match[1]);
}

export function composeFocusMarker(
  msOrMinutes: number,
  unit: "ms" | "min" = "min",
): string {
  if (unit === "min") {
    const n = Math.min(180, Math.max(1, Math.round(msOrMinutes)));
    return `@focus(${n}m)`;
  }
  const totalSec = Math.max(1, Math.round(msOrMinutes / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0 && m > 0 && s > 0) return `@focus(${h}h${m}m${s}s)`;
  if (h > 0 && m > 0) return `@focus(${h}h${m}m)`;
  if (h > 0 && s > 0) return `@focus(${h}h${s}s)`;
  if (h > 0) return `@focus(${h}h)`;
  if (m > 0 && s > 0) return `@focus(${m}m${s}s)`;
  if (m > 0) return `@focus(${m}m)`;
  return `@focus(${s}s)`;
}

export function setFocusOnLine(
  markdown: string,
  lineIndex: number,
  minutes: number | null,
): string {
  const lines = markdown.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  let line = lines[lineIndex];
  line = line
    .replace(new RegExp(FOCUS_RE.source, "gi"), "")
    .replace(/\s{2,}/g, " ")
    .trimEnd();
  if (minutes != null) {
    const marker = composeFocusMarker(minutes, "min");
    line = line.trimEnd() ? `${line.trimEnd()} ${marker}` : marker;
  }
  lines[lineIndex] = line;
  return lines.join("\n");
}
