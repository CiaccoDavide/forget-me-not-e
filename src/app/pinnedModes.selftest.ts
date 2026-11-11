/**
 * Run: npx vite-node src/app/pinnedModes.selftest.ts
 */
import { MODE_NAV_RAIL } from "./modeNav";
import {
  DEFAULT_PINNED_MODES,
  movePinnedMode,
  orderedRailModeIds,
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
pins = togglePinnedMode(["brief"], "brief");
assert(pins.length === 0, "unpin last allowed");
pins = movePinnedMode(["note", "brief", "calendar"], "brief", -1);
assert(pins[0] === "brief", "move up");

const ordered = orderedRailModeIds(DEFAULT_PINNED_MODES);
assert(ordered.length === MODE_NAV_RAIL.length, "ordered covers rail");
assert(ordered.slice(0, 4).join(",") === DEFAULT_PINNED_MODES.join(","), "pins first");
assert(new Set(ordered).size === ordered.length, "ordered unique");

console.log("pinnedModes.selftest: ok");
