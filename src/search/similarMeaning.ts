/** Search panel "Similar meaning" section from the semantic index (#184). */
import type { SemanticHit } from "../assist/vaultContext";
import type { SearchCorpus, SearchHit } from "./types";

const MIN_QUERY_CHARS = 3;
const SNIPPET_CHARS = 160;
/** `#tag` or `scope:value` tokens belong to the Search language, not prose. */
const FILTER_TOKEN = /(^|\s)(#\S|[a-z]+:\S)/i;

/** Whether a query is plain language worth sending to the semantic index. */
export function shouldQuerySemantic(query: string): boolean {
  const q = query.trim();
  return q.length >= MIN_QUERY_CHARS && !FILTER_TOKEN.test(q.replace(/\d+:\d+/g, ""));
}

/**
 * One hit per note, best first, leaving out notes already among the exact
 * hits of this vault. Each hit opens at the chunk's first non-empty line.
 */
export function similarMeaningHits(
  semantic: SemanticHit[],
  exact: SearchHit[],
  corpus: SearchCorpus,
): SearchHit[] {
  const norm = (p: string) => p.replace(/\\/g, "/");
  const taken = new Set(exact.filter((h) => !h.vaultPath).map((h) => norm(h.path)));
  const out: SearchHit[] = [];
  for (const hit of [...semantic].sort((a, b) => b.score - a.score)) {
    const path = norm(hit.path);
    if (taken.has(path)) continue;
    taken.add(path);
    const lines = (hit.text ?? "").split("\n");
    const offset = Math.max(0, lines.findIndex((l) => l.trim()));
    const line = (lines[offset] ?? "").trim();
    const doc = corpus.byPath.get(hit.path) ?? corpus.byPath.get(path);
    out.push({
      path: doc?.path ?? path,
      name: doc?.name ?? path.split("/").pop()?.replace(/\.md$/i, "") ?? path,
      lineIndex: hit.startLine + offset,
      snippet: line.length > SNIPPET_CHARS ? `${line.slice(0, SNIPPET_CHARS)}…` : line,
      score: hit.score,
    });
  }
  return out;
}
