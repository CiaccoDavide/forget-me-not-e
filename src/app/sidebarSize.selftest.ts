/**
 * Run: npx vite-node src/app/sidebarSize.selftest.ts
 * Sidebar resize (#68).
 */
import { SIDEBAR_MAX, SIDEBAR_MIN, clampSidebarWidth, sidebarWidthForKey } from "./sidebarSize";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
assert(clampSidebarWidth(100) === SIDEBAR_MIN && clampSidebarWidth(9999) === SIDEBAR_MAX, "clamps");
assert(clampSidebarWidth(Number.NaN) === 240, "NaN → default");
assert(sidebarWidthForKey(240, "ArrowRight", false) === 256, "right widens (LTR)");
assert(sidebarWidthForKey(240, "ArrowLeft", false) === 224, "left narrows (LTR)");
assert(sidebarWidthForKey(240, "ArrowLeft", true) === 256, "left widens (RTL, sidebar on the right)");
assert(sidebarWidthForKey(240, "Home", false) === SIDEBAR_MIN && sidebarWidthForKey(240, "End", false) === SIDEBAR_MAX, "home/end");
assert(sidebarWidthForKey(240, "x", false) === null, "other keys");
console.log("sidebarSize.selftest: ok");
