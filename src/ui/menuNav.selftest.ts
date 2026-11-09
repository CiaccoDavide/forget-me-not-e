/**
 * Run: npx vite-node src/ui/menuNav.selftest.ts
 * Menu keyboard navigation (#66): wraps, skips disabled items.
 */
import { menuNavIndex } from "./menuNav";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const disabled = [false, true, false, false]; // item 1 disabled
assert(menuNavIndex(disabled, -1, "ArrowDown") === 0, "first from none");
assert(menuNavIndex(disabled, 0, "ArrowDown") === 2, "skips disabled");
assert(menuNavIndex(disabled, 3, "ArrowDown") === 0, "wraps down");
assert(menuNavIndex(disabled, 0, "ArrowUp") === 3, "wraps up");
assert(menuNavIndex(disabled, 2, "ArrowUp") === 0, "skips disabled up");
assert(menuNavIndex(disabled, 2, "Home") === 0 && menuNavIndex(disabled, 0, "End") === 3, "home/end");
assert(menuNavIndex([true, true], 0, "ArrowDown") === -1, "all disabled");
assert(menuNavIndex(disabled, 2, "x") === 2, "other keys keep index");
console.log("menuNav.selftest: ok");
