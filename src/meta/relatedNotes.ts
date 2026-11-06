import { backlinksFor } from "./backlinks";
import type { IndexedNote } from "./types";

export type RelatedNote = {
  path: string;
  name: string;
  score: number;
  reasons: ("wiki" | "backlink" | "tag")[];
};

function normPath(path: string): string {
  return path.replace(/\\/g, "/").toLowerCase();
}

/** Rank nearby notes by wiki links, backlinks, and shared tags (no embeddings). */
export function relatedNotesFor(
  notePath: string,
  notes: IndexedNote[],
  limit = 8,
): RelatedNote[] {
  const self = notes.find((n) => normPath(n.path) === normPath(notePath));
  if (!self) return [];

  const scores = new Map<
    string,
    { note: IndexedNote; score: number; reasons: Set<"wiki" | "backlink" | "tag"> }
  >();

  const bump = (
    note: IndexedNote,
    amount: number,
    reason: "wiki" | "backlink" | "tag",
  ) => {
    if (normPath(note.path) === normPath(notePath)) return;
    const cur = scores.get(note.path) ?? {
      note,
      score: 0,
      reasons: new Set<"wiki" | "backlink" | "tag">(),
    };
    cur.score += amount;
    cur.reasons.add(reason);
    scores.set(note.path, cur);
  };

  const byPath = new Map(notes.map((n) => [normPath(n.path), n]));

  for (const target of self.wikiPaths) {
    const hit = byPath.get(normPath(target));
    if (hit) bump(hit, 3, "wiki");
  }

  for (const bl of backlinksFor(notePath, notes)) {
    bump(bl, 3, "backlink");
  }

  const selfTags = new Set(self.tagKeys);
  if (selfTags.size > 0) {
    for (const note of notes) {
      let shared = 0;
      for (const key of note.tagKeys) {
        if (selfTags.has(key)) shared += 1;
      }
      if (shared > 0) bump(note, shared, "tag");
    }
  }

  return [...scores.values()]
    .sort(
      (a, b) =>
        b.score - a.score || a.note.name.localeCompare(b.note.name),
    )
    .slice(0, limit)
    .map((e) => ({
      path: e.note.path,
      name: e.note.name,
      score: e.score,
      reasons: [...e.reasons],
    }));
}
