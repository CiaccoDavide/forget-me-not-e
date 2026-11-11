/**
 * Run: npx vite-node src/app/sidebarSize.selftest.ts
 * Sidebar resize (#68) + collapse (#152).
 */
import {
  SIDEBAR_COLLAPSE_THRESHOLD,
  SIDEBAR_COLLAPSED,
  SIDEBAR_MAX,
  SIDEBAR_MIN,
  clampSidebarWidth,
  resolveSidebarDrag,
  sidebarResizeForKey,
  sidebarWidthForKey,
} from "./sidebarSize";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
assert(clampSidebarWidth(100) === SIDEBAR_MIN && clampSidebarWidth(9999) === SIDEBAR_MAX, "clamps");
assert(clampSidebarWidth(Number.NaN) === 240, "NaN → default");
assert(sidebarWidthForKey(240, "ArrowRight", false) === 256, "right widens (LTR)");
assert(sidebarWidthForKey(240, "ArrowLeft", false) === 224, "left narrows (LTR)");
assert(sidebarWidthForKey(240, "ArrowLeft", true) === 256, "left widens (RTL, sidebar on the right)");
assert(sidebarWidthForKey(240, "Home", false) === SIDEBAR_MIN && sidebarWidthForKey(240, "End", false) === SIDEBAR_MAX, "home/end legacy");
assert(sidebarWidthForKey(240, "x", false) === null, "other keys");

const dragNarrow = resolveSidebarDrag(200, -(200 - SIDEBAR_COLLAPSE_THRESHOLD + 1), {
  collapsed: false,
  lastExpandedWidth: 240,
});
assert(dragNarrow.collapsed && dragNarrow.width === SIDEBAR_COLLAPSED, "drag below threshold collapses");

const dragExpand = resolveSidebarDrag(SIDEBAR_COLLAPSED, 20, {
  collapsed: true,
  lastExpandedWidth: 260,
});
assert(!dragExpand.collapsed && dragExpand.width === 260, "drag out from collapsed restores");

const keyCollapse = sidebarResizeForKey(SIDEBAR_MIN, "ArrowLeft", false, {
  collapsed: false,
  lastExpandedWidth: 240,
});
assert(keyCollapse?.collapsed === true, "narrow past min collapses");

const keyExpand = sidebarResizeForKey(SIDEBAR_COLLAPSED, "ArrowRight", false, {
  collapsed: true,
  lastExpandedWidth: 300,
});
assert(keyExpand?.collapsed === false && keyExpand.width === 300, "widen from collapsed expands");

console.log("sidebarSize.selftest: ok");
