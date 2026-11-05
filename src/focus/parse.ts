/** `@focus(25m)` or `@focus(25)` — minutes for a linked countdown. */
export const FOCUS_RE = /@focus\((\d+)\s*m?\)/i;

export function parseFocusMinutes(text: string): number | null {
  const match = text.match(FOCUS_RE);
  if (!match) return null;
  const n = Number(match[1]);
  if (!Number.isFinite(n) || n < 1 || n > 180) return null;
  return Math.round(n);
}

export function composeFocusMarker(minutes: number): string {
  const n = Math.min(180, Math.max(1, Math.round(minutes)));
  return `@focus(${n}m)`;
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
    const marker = composeFocusMarker(minutes);
    line = line.trimEnd() ? `${line.trimEnd()} ${marker}` : marker;
  }
  lines[lineIndex] = line;
  return lines.join("\n");
}
