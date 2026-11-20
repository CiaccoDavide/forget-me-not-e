/**
 * Run: npx vite-node src/app/treeSelection.selftest.ts
 * Note tree multi-select (#124).
 */
import type { TreeKeyRow } from "./treeKeys";
import {
  clearTreeSelection,
  decodeNoteDragPaths,
  encodeNoteDragPaths,
  notePathsInRange,
  selectAllVisibleNotes,
  selectNoteRange,
  selectOnlyNote,
  selectionAfterOpen,
  toggleNotePath,
  visibleNotePaths,
  type TreeSelection,
} from "./treeSelection";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const rows: TreeKeyRow[] = [
  { kind: "folder", path: "Projects", depth: 0 },
  { kind: "note", path: "Projects/a.md", depth: 1 },
  { kind: "note", path: "Projects/b.md", depth: 1 },
  { kind: "folder", path: "Projects/Old", depth: 1 },
  { kind: "note", path: "Projects/Old/c.md", depth: 2 },
  { kind: "note", path: "top.md", depth: 0 },
];

assert(
  visibleNotePaths(rows).join(",") ===
    "Projects/a.md,Projects/b.md,Projects/Old/c.md,top.md",
  "visible notes skip folders",
);

assert(
  notePathsInRange(rows, "Projects/a.md", "Projects/Old/c.md").join(",") ===
    "Projects/a.md,Projects/b.md,Projects/Old/c.md",
  "range spans folders but only picks notes",
);

assert(
  notePathsInRange(rows, "top.md", "Projects/b.md").join(",") ===
    "Projects/b.md,Projects/Old/c.md,top.md",
  "range works either direction",
);

let sel: TreeSelection = selectOnlyNote("Projects/a.md");
assert(sel.paths.size === 1 && sel.anchor === "Projects/a.md", "select only");

sel = toggleNotePath(sel, "top.md");
assert(sel.paths.has("Projects/a.md") && sel.paths.has("top.md"), "toggle add");
sel = toggleNotePath(sel, "Projects/a.md");
assert(!sel.paths.has("Projects/a.md") && sel.paths.has("top.md"), "toggle remove");

sel = selectNoteRange(rows, { paths: new Set(), anchor: "Projects/a.md" }, "Projects/Old/c.md");
assert(
  [...sel.paths].sort().join(",") ===
    "Projects/Old/c.md,Projects/a.md,Projects/b.md",
  "shift range from anchor",
);

sel = selectAllVisibleNotes(rows);
assert(sel.paths.size === 4, "select all visible");
assert(clearTreeSelection().paths.size === 0, "clear");

const encoded = encodeNoteDragPaths(["a.md", "b.md"]);
assert(
  decodeNoteDragPaths(encoded, "").join(",") === "a.md,b.md",
  "multi drag encode",
);
assert(
  decodeNoteDragPaths("", "solo.md").join(",") === "solo.md",
  "legacy single drag",
);

// Plain tap on a phone opens without selecting (#191); desktop selects.
assert(selectionAfterOpen("a.md", { touch: false }).paths.has("a.md"), "desktop click selects");
assert(selectionAfterOpen("a.md", { touch: true }).paths.size === 0, "phone tap opens only");
assert(selectionAfterOpen("a.md", { touch: true }).anchor === null, "no anchor on phone tap");

console.log("treeSelection.selftest: ok");
