/**
 * Run: npx --yes vite-node src/history/diffView.selftest.ts
 * Note history diff (#113): folding, counts, and the "only in snapshot" text.
 */
import { collapseDiff, historyDiff, summarizeDiff } from "./diffView";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const text = (n: number, edit?: (lines: string[]) => void) => {
  const lines = Array.from({ length: n }, (_, i) => `line ${i + 1}`);
  edit?.(lines);
  return lines.join("\n");
};

// identical
let d = historyDiff(text(40), text(40));
assert(d.summary.identical && d.rows.length === 1 && d.rows[0]!.kind === "gap" && d.rows[0]!.count === 40, "identical texts fold to one gap");
assert(d.onlyInOlder === "", "nothing to recover");

// one changed line in the middle: 3 lines of context each side
d = historyDiff(text(40), text(40, (l) => (l[19] = "CHANGED")));
assert(d.summary.added === 1 && d.summary.removed === 1 && !d.summary.identical, "one line replaced");
const shape = d.rows.map((r) => (r.kind === "gap" ? `gap${r.count}` : r.type)).join(",");
assert(shape === "gap16,equal,equal,equal,del,add,equal,equal,equal,gap17", `shape: ${shape}`);
assert(d.onlyInOlder === "line 20", "the old line can be recovered");

// changes close together share their context; edges need no gap
d = historyDiff(text(12), text(12, (l) => {
  l[0] = "A";
  l[4] = "B";
}));
assert(!d.rows.slice(0, 9).some((r) => r.kind === "gap"), "nearby changes are not split by a gap");
assert(d.rows[d.rows.length - 1]!.kind === "gap", "tail folded");

// deletion and insertion
d = historyDiff("a\nb\nc", "a\nc\nd");
assert(d.summary.removed === 1 && d.summary.added === 1 && d.onlyInOlder === "b", "b removed, d added");
d = historyDiff("", "new note");
assert(d.summary.added === 1 && d.summary.removed === 0, "empty → text");
d = historyDiff("old only", "");
assert(d.summary.removed === 1 && d.onlyInOlder === "old only", "text → empty");

// context width is respected; 0 shows only changes
const lines = [
  { type: "equal" as const, text: "1" },
  { type: "equal" as const, text: "2" },
  { type: "del" as const, text: "x" },
  { type: "equal" as const, text: "3" },
  { type: "equal" as const, text: "4" },
];
assert(collapseDiff(lines, 0).map((r) => r.kind).join() === "gap,line,gap", "context 0");
assert(collapseDiff(lines, 1).length === 5 && collapseDiff(lines, 1)[0]!.kind === "gap", "context 1");
assert(collapseDiff(lines, 5).every((r) => r.kind === "line"), "wide context shows everything");
assert(summarizeDiff(lines).removed === 1, "summary");

// CRLF input does not show every line as changed
assert(historyDiff("a\r\nb\r\n", "a\nb\n").summary.identical, "line endings ignored");

console.log("history diff selftest ok");
