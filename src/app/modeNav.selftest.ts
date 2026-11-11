/**
 * Run: npx vite-node src/app/modeNav.selftest.ts
 */
import {
  MODE_NAV_BY_ID,
  MODE_NAV_RAIL,
  MODE_NAV_SETTINGS,
  recentNotePaths,
} from "./modeNav";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(MODE_NAV_RAIL[0]?.id === "note", "notes first");
assert(MODE_NAV_RAIL.every((e) => e.id !== "settings"), "settings not in middle");
assert(MODE_NAV_SETTINGS.id === "settings", "settings entry");
assert(MODE_NAV_BY_ID.note && MODE_NAV_BY_ID.settings, "lookup");

const recent = recentNotePaths(["a.md", "b.md", "a.md", "c.md"], {
  exclude: ["b.md"],
  limit: 10,
});
assert(recent.join(",") === "c.md,a.md", `recent got ${recent.join(",")}`);

console.log("modeNav.selftest: ok");
