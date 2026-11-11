/**
 * Run: npx vite-node src/app/pinnedModes.selftest.ts
 */
import {
  DEFAULT_PINNED_MODES,
  movePinnedMode,
  resolvePinnedModes,
  togglePinnedMode,
} from "./pinnedModes";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(resolvePinnedModes(null).join(",") === DEFAULT_PINNED_MODES.join(","), "default");
assert(resolvePinnedModes([]).join(",") === DEFAULT_PINNED_MODES.join(","), "empty→default");
assert(
  resolvePinnedModes(["board", "nope", "board", "news"]).join(",") === "board,news",
  "filter+dedupe",
);

let pins = resolvePinnedModes(["note", "brief"]);
pins = togglePinnedMode(pins, "calendar");
assert(pins.includes("calendar"), "pin add");
pins = togglePinnedMode(pins, "brief");
assert(!pins.includes("brief"), "pin remove");
pins = movePinnedMode(["note", "brief", "calendar"], "brief", -1);
assert(pins[0] === "brief", "move up");

console.log("pinnedModes.selftest: ok");
