/**
 * Run: npx vite-node src/board/columnSnap.selftest.ts
 * Phone board column indicator (#200): which snapped column is in view.
 */
import { snapColumnIndex } from "./columnSnap";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// 4 columns, 300 px viewport, 1200 px content → 300 px per column step.
const at = (left: number) =>
  snapColumnIndex({ scrollLeft: left, scrollWidth: 1200, clientWidth: 300, count: 4 });
assert(at(0) === 0, "start");
assert(at(300) === 1, "second");
assert(at(140) === 0 && at(160) === 1, "rounds to the nearest column");
assert(at(900) === 3, "end");
assert(at(5000) === 3, "clamped high");
// RTL: scrollLeft runs negative from 0.
assert(at(-600) === 2, "rtl");
// Degenerate: a single column or nothing to scroll.
assert(snapColumnIndex({ scrollLeft: 0, scrollWidth: 300, clientWidth: 300, count: 1 }) === 0, "one");
assert(snapColumnIndex({ scrollLeft: 0, scrollWidth: 300, clientWidth: 300, count: 0 }) === 0, "none");

console.log("columnSnap.selftest: ok");
