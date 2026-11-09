/**
 * Run: npx vite-node src/app/treeKeys.selftest.ts
 * Note tree keyboard navigation (#65).
 */
import { treeKeyAction, type TreeKeyRow } from "./treeKeys";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// Projects/ (open) > plan.md ; Projects/Old (closed) ; top.md
const rows: TreeKeyRow[] = [
  { kind: "folder", path: "Projects", depth: 0 },
  { kind: "note", path: "Projects/plan.md", depth: 1 },
  { kind: "folder", path: "Projects/Old", depth: 1 },
  { kind: "note", path: "top.md", depth: 0 },
];
const expanded = new Set(["Projects"]);
const act = (i: number, key: string, rtl = false) => treeKeyAction(rows, i, key, expanded, rtl);

assert(act(0, "ArrowDown").active === 1, "down");
assert(act(3, "ArrowDown").active === 3, "down clamps");
assert(act(0, "ArrowUp").active === 0, "up clamps");
assert(act(2, "Home").active === 0 && act(0, "End").active === 3, "home/end");

assert(act(0, "ArrowRight").active === 1, "right on open folder → first child");
assert(act(2, "ArrowRight").toggle === "Projects/Old", "right on closed folder → expand");
assert(act(0, "ArrowLeft").toggle === "Projects", "left on open folder → collapse");
assert(act(1, "ArrowLeft").active === 0, "left on child → parent");
assert(act(2, "ArrowRight", true).active === 0, "rtl: right acts as left (go to parent)");
assert(act(2, "ArrowLeft", true).toggle === "Projects/Old", "rtl: left expands");

assert(act(1, "Enter").open === "Projects/plan.md", "enter opens note");
assert(act(2, " ").toggle === "Projects/Old" && act(2, " ").selectFolder === "Projects/Old", "space toggles + selects folder");
assert(act(1, "m").move === "Projects/plan.md", "m moves a note");
assert(act(0, "m").move === undefined, "m on folder does nothing");
assert(act(1, "x").handled === false, "other keys pass through");

console.log("treeKeys.selftest: ok");
