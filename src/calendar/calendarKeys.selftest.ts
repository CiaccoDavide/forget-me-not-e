/**
 * Run: npx vite-node src/calendar/calendarKeys.selftest.ts
 * Calendar keyboard navigation and keyboard time blocks (#67).
 */
import { calendarKeyMove, parseTimeRange } from "./calendarKeys";
import { dayKey } from "./dates";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const d = new Date(2026, 10, 10); // Tue 2026-11-10
const mv = (key: string, rtl = false) => {
  const r = calendarKeyMove(d, key, rtl);
  return r ? dayKey(r) : null;
};
assert(mv("ArrowRight") === "2026-11-11", "right +1");
assert(mv("ArrowLeft") === "2026-11-09", "left -1");
assert(mv("ArrowRight", true) === "2026-11-09", "rtl right -1");
assert(mv("ArrowDown") === "2026-11-17" && mv("ArrowUp") === "2026-11-03", "week");
assert(mv("Home") === "2026-11-09" && mv("End") === "2026-11-15", "week bounds (Mon-Sun)");
assert(mv("PageDown") === "2026-12-10" && mv("PageUp") === "2026-10-10", "month");
assert(dayKey(calendarKeyMove(new Date(2026, 0, 31), "PageDown")!) === "2026-02-28", "clamps day");
assert(mv("x") === null, "other keys");

assert(JSON.stringify(parseTimeRange("9:00-10:30")) === JSON.stringify({ startMins: 540, endMins: 630 }), "range");
assert(JSON.stringify(parseTimeRange(" 14:15 – 15:00 ")) === JSON.stringify({ startMins: 855, endMins: 900 }), "en dash + spaces");
assert(parseTimeRange("10:00-09:00") === null, "end before start");
assert(parseTimeRange("25:00-26:00") === null && parseTimeRange("noon") === null, "invalid");
console.log("calendarKeys.selftest: ok");
