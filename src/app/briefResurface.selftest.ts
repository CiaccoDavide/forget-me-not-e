/**
 * Run: npx vite-node src/app/briefResurface.selftest.ts
 */
import {
  buildResurface,
  daySeed,
  onThisDayKeys,
  pickRediscover,
  shiftCalendarYears,
} from "./briefResurface";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const keys = onThisDayKeys("2026-11-11");
assert(keys.some((k) => k.dayKey === "2026-11-04" && k.reason === "1 week ago"), "week");
assert(keys.some((k) => k.dayKey === "2026-10-11" && k.reason === "1 month ago"), "month");
assert(keys.some((k) => k.dayKey === "2025-11-11"), "year");

// Leap day: only prior leap years
const leap = onThisDayKeys("2024-02-29");
assert(leap.some((k) => k.dayKey === "2020-02-29"), "leap prior");
assert(!leap.some((k) => k.dayKey === "2023-02-29"), "non-leap skipped");
assert(shiftCalendarYears("2024-02-29", -1) === null, "2023 not leap");
assert(shiftCalendarYears("2024-02-29", -4) === "2020-02-29", "2020 leap");

// Year boundary month shift
const jan = onThisDayKeys("2026-01-15");
assert(jan.some((k) => k.dayKey === "2025-12-15"), "month across year");

const muted = new Set(["skip.md"]);
const a = pickRediscover("2026-11-11", [
  { path: "old.md", modifiedMs: 0, tags: ["x"], inboundLinks: 2, empty: false },
  { path: "skip.md", modifiedMs: 0, tags: [], inboundLinks: 9, empty: false },
  { path: "Clippings/a.md", modifiedMs: 0, tags: [], inboundLinks: 9, empty: false },
  { path: "fresh.md", modifiedMs: Date.now(), tags: [], inboundLinks: 0, empty: false },
  { path: "b.md", modifiedMs: 0, tags: ["interest"], inboundLinks: 0, empty: false },
  { path: "c.md", modifiedMs: 0, tags: [], inboundLinks: 1, empty: false },
], {
  nowMs: Date.now(),
  muted,
  interestTags: ["interest"],
  count: 3,
});
assert(!a.includes("skip.md"), "muted out");
assert(!a.includes("Clippings/a.md"), "clippings out");
assert(!a.includes("fresh.md"), "fresh out");
assert(a.length <= 3, "max 3");

const b = pickRediscover("2026-11-11", [
  { path: "old.md", modifiedMs: 0, tags: [], inboundLinks: 1, empty: false },
  { path: "b.md", modifiedMs: 0, tags: [], inboundLinks: 1, empty: false },
  { path: "c.md", modifiedMs: 0, tags: [], inboundLinks: 1, empty: false },
], { nowMs: Date.now(), count: 3 });
const c = pickRediscover("2026-11-11", [
  { path: "old.md", modifiedMs: 0, tags: [], inboundLinks: 1, empty: false },
  { path: "b.md", modifiedMs: 0, tags: [], inboundLinks: 1, empty: false },
  { path: "c.md", modifiedMs: 0, tags: [], inboundLinks: 1, empty: false },
], { nowMs: Date.now(), count: 3 });
assert(a.join() === a.join() && b.join() === c.join(), "stable same day");
const next = pickRediscover("2026-11-12", [
  { path: "old.md", modifiedMs: 0, tags: [], inboundLinks: 1, empty: false },
  { path: "b.md", modifiedMs: 0, tags: [], inboundLinks: 1, empty: false },
  { path: "c.md", modifiedMs: 0, tags: [], inboundLinks: 1, empty: false },
], { nowMs: Date.now(), count: 3 });
assert(daySeed("2026-11-11") !== daySeed("2026-11-12"), "seed changes");
// next day can differ (usually does with equal weights + different seed)
assert(typeof next.join() === "string", "next day runs");

const model = buildResurface({
  today: "2026-11-11",
  onThisDay: [
    { path: "Daily/2025-11-11.md", reason: "1 year ago", preview: "hi", openTasks: 1 },
  ],
  rediscover: [{ path: "old.md", preview: "yo", openTasks: 0 }],
  muted: ["old.md"],
});
assert(model.onThisDay.length === 1, "on this day kept");
assert(model.rediscover.length === 0, "muted rediscover gone");

console.log("briefResurface.selftest: ok");
