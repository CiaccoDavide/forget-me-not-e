/**
 * Run: npx vite-node src/ui/contextMenuPosition.selftest.ts
 */
import { clampMenuPosition } from "./contextMenuPosition";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const a = clampMenuPosition(10, 10, 160, 200, 800, 600);
assert(a.left === 10 && a.top === 10, "keeps in-bounds point");

const b = clampMenuPosition(790, 590, 160, 200, 800, 600);
assert(b.left === 800 - 160 - 8 && b.top === 600 - 200 - 8, "clamps bottom-right");

const c = clampMenuPosition(-40, -20, 100, 80, 400, 300);
assert(c.left === 8 && c.top === 8, "clamps top-left past pad");

const d = clampMenuPosition(0, 0, 500, 400, 200, 150);
assert(d.left === 8 && d.top === 8, "oversized menu sticks to pad");

console.log("contextMenuPosition.selftest: ok");
