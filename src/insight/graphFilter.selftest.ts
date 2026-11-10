/**
 * Run: npx vite-node src/insight/graphFilter.selftest.ts
 */
import {
  filterGraph,
  matchGraphNotes,
  normalizeInsightMapMode,
} from "./graphFilter";
import type { GraphEdge, IndexedNote } from "../meta/types";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

assert(normalizeInsightMapMode("wikiOnly") === "wikiOnly", "mode wiki");
assert(normalizeInsightMapMode("nope") === "all", "mode fallback");

const notes = [
  { path: "a.md", name: "Alpha" },
  { path: "b/Beta.md", name: "Beta" },
  { path: "c.md", name: "Gamma" },
];

assert(matchGraphNotes(notes, "").length === 0, "empty query");
assert(
  matchGraphNotes(notes, "bet").map((n) => n.path).join(",") === "b/Beta.md",
  "name match",
);
assert(
  matchGraphNotes(notes, "b/").map((n) => n.path).join(",") === "b/Beta.md",
  "path match",
);

function note(path: string, name: string): IndexedNote {
  return {
    path,
    name,
    tags: [],
    tagKeys: [],
    category: null,
    wikiTargets: [],
    wikiPaths: [],
  };
}

const indexed = [note("a.md", "Alpha"), note("b/Beta.md", "Beta"), note("c.md", "Gamma")];
const edges: GraphEdge[] = [
  { from: "a.md", to: "c.md", kind: "wiki" },
  { from: "a.md", to: "b/Beta.md", kind: "tag" },
];
const wiki = filterGraph({
  notes: indexed,
  edges,
  mode: "wikiOnly",
  maxNodes: 200,
});
assert(wiki.edges.every((e) => e.kind === "wiki"), "wiki-only edges");
assert(wiki.notes.length === 2, "wiki-only nodes connected");

console.log("graphFilter.selftest: ok");
