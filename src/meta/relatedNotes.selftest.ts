/**
 * Run: npx vite-node src/meta/relatedNotes.selftest.ts
 * Related notes, incl. the "similar" source from the semantic index (#183).
 */
import { relatedNotesFor } from "./relatedNotes";
import type { IndexedNote } from "./types";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const note = (path: string, extra: Partial<IndexedNote> = {}): IndexedNote => ({
  path,
  name: path.replace(/\.md$/, ""),
  tags: [],
  tagKeys: [],
  category: null,
  wikiTargets: [],
  wikiPaths: [],
  ...extra,
});

const notes = [
  note("Dogs.md", { wikiPaths: ["Walks.md"], tagKeys: ["pets"] }),
  note("Walks.md"),
  note("Cats.md", { tagKeys: ["pets"] }),
  note("Puppy food.md"),
  note("Taxes.md"),
];

// Feature off: no `similar` argument → same as before.
const off = relatedNotesFor("Dogs.md", notes);
assert(
  JSON.stringify(off.map((r) => [r.path, r.reasons])) ===
    JSON.stringify([
      ["Walks.md", ["wiki"]],
      ["Cats.md", ["tag"]],
    ]),
  JSON.stringify(off),
);
assert(
  JSON.stringify(relatedNotesFor("Dogs.md", notes, 8, [])) === JSON.stringify(off),
  "empty similar list changes nothing",
);

// Feature on: a note with no links or tags in common shows up as `similar`.
const on = relatedNotesFor("Dogs.md", notes, 8, [
  { path: "Puppy food.md", score: 0.82 },
  { path: "Walks.md", score: 0.6 },
  { path: "Dogs.md", score: 1 },
  { path: "Missing.md", score: 0.9 },
]);
const puppy = on.find((r) => r.path === "Puppy food.md");
assert(puppy && puppy.reasons.join() === "similar", JSON.stringify(on));
const walks = on.find((r) => r.path === "Walks.md");
assert(walks && walks.reasons.join() === "wiki,similar", "reasons combine");
assert(on[0].path === "Walks.md", "wiki + similar ranks first");
assert(!on.some((r) => r.path === "Dogs.md"), "never the note itself");
assert(!on.some((r) => r.path === "Missing.md"), "only notes that exist");
assert(!on.some((r) => r.path === "Taxes.md"), "unrelated note left out");

console.log("relatedNotes.selftest: ok");
