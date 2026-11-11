/**
 * Keep wiki links working after a note is renamed or moved (#106).
 * Pure: finds the links that would stop resolving to the note and rewrites
 * only their target, preserving `#heading`, `|alias` and `![[…]]`.
 */
import { wikiInsertText, type NoteRef } from "../editor/completions/linkContext";
import { createWikiResolver } from "./wiki";

const LINK_RE = /(!?\[\[)([^\]|#\n]+)((?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\])/g;
const FENCE_RE = /^\s*(`{3,}|~{3,})/;

/**
 * Rewrite wiki targets outside fenced blocks and inline code. `map` returns
 * the new target, or null to leave a link alone.
 */
export function rewriteWikiTargets(
  markdown: string,
  map: (target: string) => string | null,
): string {
  const lines = markdown.split("\n");
  let fence: string | null = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const m = FENCE_RE.exec(line);
    if (m) {
      const marker = m[1]![0]!;
      if (fence == null) fence = marker;
      else if (fence === marker) fence = null;
      continue;
    }
    if (fence != null || !line.includes("[[")) continue;
    // Split on inline code spans; only even segments are prose.
    const parts = line.split(/(`+[^`]*`+)/);
    for (let p = 0; p < parts.length; p += 2) {
      parts[p] = parts[p]!.replace(LINK_RE, (full, open: string, target: string, rest: string) => {
        const next = map(target.trim());
        return next == null ? full : `${open}${next}${rest}`;
      });
    }
    lines[i] = parts.join("");
  }
  return lines.join("\n");
}

export type LinkUpdate = { path: string; before: string; after: string; links: number };

/**
 * For each candidate note body, rewrite links that pointed at `from` before
 * the rename and would not point at `to` after it.
 */
export function planLinkUpdates(opts: {
  notesBefore: readonly NoteRef[];
  notesAfter: readonly NoteRef[];
  from: string;
  to: string;
  bodies: ReadonlyArray<{ path: string; body: string }>;
}): LinkUpdate[] {
  const before = createWikiResolver(opts.notesBefore);
  const after = createWikiResolver(opts.notesAfter);
  const renamed = opts.notesAfter.find((n) => n.path === opts.to);
  if (!renamed) return [];
  const replacement = wikiInsertText(renamed, opts.notesAfter);
  const out: LinkUpdate[] = [];
  for (const { path, body } of opts.bodies) {
    let links = 0;
    const next = rewriteWikiTargets(body, (target) => {
      if (before(target) !== opts.from) return null;
      if (after(target) === opts.to) return null; // still resolves: leave as written
      links += 1;
      return replacement;
    });
    if (links > 0 && next !== body) out.push({ path, before: body, after: next, links });
  }
  return out;
}
