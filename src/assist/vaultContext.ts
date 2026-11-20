/**
 * Vault RAG for Assist: lexical hits over SearchCorpus, fused with semantic
 * hits from the opt-in embeddings index (#110) by reciprocal-rank fusion.
 */

import { searchCorpus } from "../search/corpus";
import type { SearchCorpus, SearchHit } from "../search/types";

const CONTEXT_RADIUS = 3;
const HIT_LIMIT = 12;
const MIN_HITS_BEFORE_TOKENS = 4;
const CHAR_BUDGET = 3000;
/** Reciprocal-rank fusion constant (the usual 60). */
const RRF_K = 60;
const MAX_SEMANTIC_LINES = 12;
const STOP = new Set([
  "the",
  "and",
  "for",
  "are",
  "but",
  "not",
  "you",
  "all",
  "can",
  "had",
  "her",
  "was",
  "one",
  "our",
  "out",
  "has",
  "have",
  "this",
  "that",
  "with",
  "from",
  "your",
  "what",
  "when",
  "where",
  "which",
  "will",
  "would",
  "could",
  "should",
  "about",
  "into",
  "than",
  "then",
  "them",
  "they",
  "been",
  "being",
  "some",
  "such",
  "only",
  "other",
  "also",
  "just",
  "like",
  "note",
  "notes",
  "please",
  "help",
  "tell",
  "show",
  "find",
  "give",
  "make",
  "does",
  "did",
  "how",
  "why",
  "who",
  "una",
  "uno",
  "del",
  "della",
  "delle",
  "dei",
  "che",
  "per",
  "con",
  "una",
]);

/** A chunk from the semantic index (Rust `SemanticHit`). */
export type SemanticHit = {
  path: string;
  /** 0-based, inclusive. */
  startLine: number;
  endLine: number;
  score: number;
  /** The chunk's lines as read from disk. */
  text?: string;
};

type Snippet = { path: string; startLine: number; lines: string[] };

export type VaultContextResult = {
  block: string;
  noteCount: number;
  hitCount: number;
};

function significantTokens(query: string): string[] {
  const parts = query
    .toLowerCase()
    .split(/[^a-z0-9àèéìòùäöüß_-]+/i)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3 && !STOP.has(p));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    if (seen.has(p)) continue;
    seen.add(p);
    out.push(p);
    if (out.length >= 8) break;
  }
  return out;
}

function mergeHits(hits: SearchHit[]): SearchHit[] {
  const byKey = new Map<string, SearchHit>();
  for (const h of hits) {
    const key = `${h.path}:${h.lineIndex}`;
    const prev = byKey.get(key);
    if (!prev || h.score > prev.score) byKey.set(key, h);
  }
  return Array.from(byKey.values()).sort(
    (a, b) =>
      b.score - a.score ||
      a.path.localeCompare(b.path) ||
      a.lineIndex - b.lineIndex,
  );
}

function expandHit(corpus: SearchCorpus, hit: SearchHit): Snippet | null {
  const doc = corpus.byPath.get(hit.path);
  if (!doc || doc.lines.length === 0) return null;
  const start = Math.max(0, hit.lineIndex - CONTEXT_RADIUS);
  const end = Math.min(doc.lines.length - 1, hit.lineIndex + CONTEXT_RADIUS);
  const lines = doc.lines.slice(start, end + 1);
  if (lines.every((l) => !l.trim())) return null;
  return { path: hit.path, startLine: start, lines };
}

/**
 * Build a vault context block for Assist, or null if nothing useful matched.
 * Does not mutate the corpus.
 */
function semanticSnippet(hit: SemanticHit): Snippet | null {
  const lines = (hit.text ?? "").split("\n").slice(0, MAX_SEMANTIC_LINES);
  if (lines.every((l) => !l.trim())) return null;
  return { path: hit.path.replace(/\\/g, "/"), startLine: hit.startLine, lines };
}

/**
 * Merge ranked snippet lists by reciprocal-rank fusion. Snippets of the same
 * note whose line ranges overlap count as one (the first one seen is kept).
 */
export function fuseSnippets(lists: Snippet[][]): Snippet[] {
  const fused: { snippet: Snippet; score: number }[] = [];
  for (const list of lists) {
    list.forEach((snippet, rank) => {
      const end = snippet.startLine + snippet.lines.length - 1;
      const same = fused.find(
        (f) =>
          f.snippet.path === snippet.path &&
          f.snippet.startLine <= end &&
          snippet.startLine <= f.snippet.startLine + f.snippet.lines.length - 1,
      );
      const score = 1 / (RRF_K + rank + 1);
      if (same) same.score += score;
      else fused.push({ snippet, score });
    });
  }
  return fused
    .map((f, i) => ({ ...f, i }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((f) => f.snippet);
}

export function retrieveVaultContext(
  corpus: SearchCorpus,
  query: string,
  opts?: {
    excludePath?: string | null;
    charBudget?: number;
    semanticHits?: SemanticHit[];
  },
): VaultContextResult | null {
  const q = query.trim();
  const semanticHits = opts?.semanticHits ?? [];
  if (!q || (corpus.docs.length === 0 && semanticHits.length === 0)) return null;

  const exclude = opts?.excludePath?.replace(/\\/g, "/") ?? null;
  const budget = opts?.charBudget ?? CHAR_BUDGET;

  let hits = searchCorpus(corpus, q, HIT_LIMIT);
  if (hits.length < MIN_HITS_BEFORE_TOKENS) {
    const extras: SearchHit[] = [];
    for (const token of significantTokens(q)) {
      extras.push(...searchCorpus(corpus, token, HIT_LIMIT));
    }
    hits = mergeHits([...hits, ...extras]);
  }

  if (exclude) {
    hits = hits.filter((h) => h.path.replace(/\\/g, "/") !== exclude);
  }

  hits = hits.slice(0, HIT_LIMIT);

  const lexical = hits
    .map((h) => expandHit(corpus, h))
    .filter((s): s is Snippet => s !== null);
  const semantic = semanticHits
    .filter((h) => !exclude || h.path.replace(/\\/g, "/") !== exclude)
    .slice(0, HIT_LIMIT)
    .map(semanticSnippet)
    .filter((s): s is Snippet => s !== null);
  const snippets = fuseSnippets([lexical, semantic]);
  if (snippets.length === 0) return null;

  const chunks: string[] = [];
  const notePaths = new Set<string>();
  let used = 0;
  let hitCount = 0;

  for (const expanded of snippets) {
    const header = `${expanded.path}:${expanded.startLine + 1}`;
    const body = expanded.lines
      .map((line, i) => `${expanded.startLine + i + 1}| ${line}`)
      .join("\n");
    const piece = `### ${header}\n\`\`\`\n${body}\n\`\`\``;
    if (used + piece.length + 2 > budget && chunks.length > 0) break;
    chunks.push(piece);
    notePaths.add(expanded.path);
    hitCount += 1;
    used += piece.length + 2;
  }

  if (chunks.length === 0) return null;

  const block = `### Vault context (local notes)\n${chunks.join("\n\n")}`;
  return { block, noteCount: notePaths.size, hitCount };
}

/** Prepend vault context to the last user message (payload only). */
export function injectVaultContextIntoMessages(
  messages: { role: string; content: string }[],
  vault: VaultContextResult,
): { role: string; content: string }[] {
  const out = messages.map((m) => ({ ...m }));
  for (let i = out.length - 1; i >= 0; i -= 1) {
    if (out[i].role === "user") {
      out[i] = {
        ...out[i],
        content: `${vault.block}\n\n### User question\n${out[i].content}`,
      };
      break;
    }
  }
  return out;
}
