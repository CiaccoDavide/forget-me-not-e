/**
 * Editor completion for wiki links, heading anchors and tags (#105).
 * Pure helpers: what is being typed at the cursor, and what to offer.
 */
import { fuzzyQuickOpen } from "../../search/corpus";

export type CompletionRequest =
  /** `[[que` — note names. */
  | { kind: "wiki"; query: string; from: number }
  /** `[[Note#que` — headings of that note. */
  | { kind: "heading"; note: string; query: string; from: number }
  /** `#que` in body text, or a value on a frontmatter `tags:` line. */
  | { kind: "tag"; query: string; from: number; hash: boolean }
  /** Value on a frontmatter `category:` line. */
  | { kind: "category"; query: string; from: number };

const FENCE_RE = /^\s*(`{3,}|~{3,})/;

/** True when `pos` is inside a fenced block or an inline code span. */
export function inCode(doc: string, pos: number): boolean {
  const before = doc.slice(0, pos);
  const lines = before.split("\n");
  let fence: string | null = null;
  for (let i = 0; i < lines.length - 1; i += 1) {
    const m = FENCE_RE.exec(lines[i]!);
    if (!m) continue;
    const marker = m[1]![0]!;
    if (fence == null) fence = marker;
    else if (fence === marker) fence = null;
  }
  if (fence != null) return true;
  const line = lines[lines.length - 1]!;
  return (line.split("`").length - 1) % 2 === 1;
}

/** True when `pos` is inside the YAML frontmatter block at the top. */
export function inFrontmatter(doc: string, pos: number): boolean {
  if (!/^---\r?\n/.test(doc)) return false;
  const end = /\r?\n---[ \t]*(\r?\n|$)/.exec(doc.slice(3));
  if (!end) return true; // still being written
  return pos <= 3 + end.index;
}

/**
 * What completion, if any, applies at `pos`. `from` is where the text to be
 * replaced starts (after `[[`, after `#`, or at the start of the value).
 */
export function detectCompletion(doc: string, pos: number): CompletionRequest | null {
  const lineStart = doc.lastIndexOf("\n", pos - 1) + 1;
  const line = doc.slice(lineStart, pos);

  if (inFrontmatter(doc, pos)) {
    const fm = /^(tags|category):\s*(.*)$/i.exec(line);
    if (!fm) return null;
    if (fm[1]!.toLowerCase() === "category") {
      const value = fm[2]!.replace(/^["']/, "");
      return { kind: "category", query: value, from: pos - value.length };
    }
    // `tags: a, b` or `tags: [a, b`: complete the last item.
    const last = /([^,[\]\s"']*)$/.exec(fm[2]!)![1]!;
    return { kind: "tag", query: last.replace(/^#/, ""), from: pos - last.length, hash: false };
  }

  if (inCode(doc, pos)) return null;

  const heading = /\[\[([^[\]|#\n]+)#([^[\]|\n]*)$/.exec(line);
  if (heading) {
    return {
      kind: "heading",
      note: heading[1]!.trim(),
      query: heading[2]!,
      from: pos - heading[2]!.length,
    };
  }
  const wiki = /\[\[([^[\]|#\n]*)$/.exec(line);
  if (wiki) return { kind: "wiki", query: wiki[1]!, from: pos - wiki[1]!.length };
  // After `[[Note|` the alias is free text.
  if (/\[\[[^[\]\n]*\|[^[\]\n]*$/.test(line)) return null;

  const tag = /(^|[\s(])#([\p{L}\p{N}_/-]*)$/u.exec(line);
  if (tag) {
    const query = tag[2]!;
    // A lone `#` at the start of a line is a heading being typed.
    if (!query && line.trimStart() === "#") return null;
    return { kind: "tag", query, from: pos - query.length, hash: true };
  }
  return null;
}

export type NoteRef = { path: string; name: string };
export type WikiOption = { label: string; detail: string; insert: string };

/**
 * Shortest link text that still resolves to this note: its name when no
 * other note shares it (names win ties by list order), else its path.
 */
export function wikiInsertText(note: NoteRef, notes: readonly NoteRef[]): string {
  const lower = note.name.toLowerCase();
  const first = notes.find((n) => n.name.toLowerCase() === lower);
  const pathKey = note.path.replace(/\.md$/i, "");
  // A bare name must not be shadowed by another note's full path.
  const shadowed = notes.some(
    (n) => n !== note && n.path.replace(/\.md$/i, "").toLowerCase() === lower,
  );
  return first === note && !shadowed ? note.name : pathKey;
}

export function wikiOptions(
  notes: readonly NoteRef[],
  query: string,
  currentPath: string | null,
  limit = 30,
): WikiOption[] {
  const pool = notes.filter((n) => n.path !== currentPath);
  // fuzzyQuickOpen only reads name and path.
  const hits = fuzzyQuickOpen(pool as never, query, limit);
  const byPath = new Map(pool.map((n) => [n.path, n]));
  return hits.map((h) => {
    const note = byPath.get(h.path)!;
    const folder = note.path.includes("/") ? note.path.slice(0, note.path.lastIndexOf("/")) : "";
    return { label: note.name, detail: folder, insert: wikiInsertText(note, notes) };
  });
}

/** True when the typed text matches no existing note exactly. */
export function canCreate(notes: readonly NoteRef[], query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  return !notes.some(
    (n) => n.name.toLowerCase() === q || n.path.replace(/\.md$/i, "").toLowerCase() === q,
  );
}

export function rankByPrefix<T extends { label: string; count: number }>(
  items: readonly T[],
  query: string,
  limit = 30,
): T[] {
  const q = query.trim().toLowerCase();
  return items
    .filter((it) => !q || it.label.toLowerCase().includes(q))
    .sort((a, b) => {
      const ap = a.label.toLowerCase().startsWith(q) ? 0 : 1;
      const bp = b.label.toLowerCase().startsWith(q) ? 0 : 1;
      return ap - bp || b.count - a.count || a.label.localeCompare(b.label);
    })
    .slice(0, limit);
}
