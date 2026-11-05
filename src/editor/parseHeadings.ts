export type HeadingEntry = {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
  /** 0-based line index in the full markdown string. */
  line: number;
};

const ATX_RE = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE_RE = /^(`{3,}|~{3,})/;

/**
 * Collect ATX headings, skipping fenced code blocks.
 */
export function parseHeadings(markdown: string): HeadingEntry[] {
  const lines = markdown.split("\n");
  const out: HeadingEntry[] = [];
  let inFence = false;
  let fenceMarker = "";

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fence = line.match(FENCE_RE);
    if (fence) {
      const marker = fence[1][0];
      if (!inFence) {
        inFence = true;
        fenceMarker = marker;
      } else if (marker === fenceMarker) {
        inFence = false;
        fenceMarker = "";
      }
      continue;
    }
    if (inFence) continue;

    const m = line.match(ATX_RE);
    if (!m) continue;
    const level = m[1].length as HeadingEntry["level"];
    const text = m[2].replace(/\s+#+\s*$/, "").trim();
    if (!text) continue;
    out.push({ level, text, line: i });
  }

  return out;
}
