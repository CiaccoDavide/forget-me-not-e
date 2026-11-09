import type { SearchCorpus } from "../search/types";
import { notePathToWikiStem } from "./wikiBacklink";

const FENCE_RE = /^(`{3,}|~{3,})/;
const WIKI_SPAN_RE = /\[\[([^\]]*)\]\]/g;

export type UnlinkedHit = {
  path: string;
  name: string;
  lineIndex: number;
  start: number;
  end: number;
  snippet: string;
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Ranges of `[[…]]` spans on a line (character offsets). */
function wikiSpans(line: string): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = [];
  const re = new RegExp(WIKI_SPAN_RE.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    out.push({ start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function overlapsWiki(
  start: number,
  end: number,
  spans: Array<{ start: number; end: number }>,
): boolean {
  return spans.some((s) => start < s.end && end > s.start);
}

function makeSnippet(line: string, start: number, end: number): string {
  const max = 80;
  if (line.length <= max) return line.trim();
  const mid = Math.floor((start + end) / 2);
  let from = Math.max(0, mid - Math.floor(max / 2));
  const to = Math.min(line.length, from + max);
  from = Math.max(0, to - max);
  let snip = line.slice(from, to).trim();
  if (from > 0) snip = `…${snip}`;
  if (to < line.length) snip = `${snip}…`;
  return snip;
}

/**
 * Find plain-text mentions of the active note’s wiki stem in the search corpus.
 * Skips self, fenced code, and matches overlapping existing `[[wiki]]` spans.
 */
export function unlinkedMentionsFor(
  notePath: string,
  corpus: SearchCorpus | null | undefined,
  opts?: { minLength?: number; maxHits?: number },
): UnlinkedHit[] {
  if (!corpus) return [];
  const minLength = opts?.minLength ?? 3;
  const maxHits = opts?.maxHits ?? 40;
  const stem = notePathToWikiStem(notePath);
  if (stem.trim().length < minLength) return [];

  const needle = stem.trim();
  const re = new RegExp(`\\b${escapeRegExp(needle)}\\b`, "gi");
  const self = notePath.replace(/\\/g, "/");
  const hits: UnlinkedHit[] = [];

  for (const doc of corpus.docs) {
    if (doc.path.replace(/\\/g, "/") === self) continue;
    let inFence = false;
    let fenceMarker = "";

    for (let i = 0; i < doc.lines.length; i += 1) {
      const line = doc.lines[i];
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

      const spans = wikiSpans(line);
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(line))) {
        const start = m.index;
        const end = start + m[0].length;
        if (overlapsWiki(start, end, spans)) continue;
        hits.push({
          path: doc.path,
          name: doc.name,
          lineIndex: i,
          start,
          end,
          snippet: makeSnippet(line, start, end),
        });
        if (hits.length >= maxHits) return hits;
      }
    }
  }

  return hits;
}

/**
 * Wrap a previously scanned hit as `[[stem]]`.
 * Returns null when the line no longer matches (stale).
 */
export function wrapUnlinkedInMarkdown(
  markdown: string,
  lineIndex: number,
  start: number,
  end: number,
  stem: string,
): string | null {
  const cleaned = stem.trim().replace(/\\/g, "/").replace(/\.md$/i, "");
  if (!cleaned) return null;
  const lines = markdown.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return null;
  const line = lines[lineIndex];
  if (end <= start || end > line.length || start < 0) return null;
  const slice = line.slice(start, end);
  if (slice.toLowerCase() !== cleaned.toLowerCase()) return null;
  if (overlapsWiki(start, end, wikiSpans(line))) return null;
  lines[lineIndex] =
    `${line.slice(0, start)}[[${cleaned}]]${line.slice(end)}`;
  return lines.join("\n");
}
