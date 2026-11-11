/**
 * Run: npx vite-node src/tasks/recurrence.selftest.ts
 * Shared marker → next-occurrence fixtures (#115).
 */
import { nextOccurrenceOnce } from "./recurrence";
import {
  formatRecurrenceToken,
  parseRecurrenceToken,
  type RecurrenceRule,
} from "./types";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function rule(token: string): RecurrenceRule {
  const r = parseRecurrenceToken(token);
  assert(r, `parse ${token}`);
  return r!;
}

assert(formatRecurrenceToken(rule("day")) === "day", "fmt day");
assert(formatRecurrenceToken(rule("2week")) === "2week", "fmt 2week");
assert(formatRecurrenceToken(rule("year")) === "year", "fmt year");
assert(formatRecurrenceToken(rule("weekday")) === "weekday", "fmt weekday");
assert(formatRecurrenceToken(rule("mon,thu")) === "mon,thu", "fmt mon,thu");
assert(formatRecurrenceToken(rule("3month")) === "3month", "fmt 3month");

const fixtures: Array<[string, string, string]> = [
  // [dueIso, every-token, expected next once]
  ["2026-01-05", "day", "2026-01-06"],
  ["2026-01-05", "week", "2026-01-12"],
  ["2026-01-31", "month", "2026-02-28"], // month-end clamp
  ["2026-01-31", "3month", "2026-04-30"],
  ["2024-02-29", "year", "2025-02-28"], // leap → non-leap
  ["2026-01-05", "2week", "2026-01-19"],
  ["2026-01-05", "10day", "2026-01-15"],
  ["2026-11-09", "weekday", "2026-11-10"], // Mon → Tue
  ["2026-11-13", "weekday", "2026-11-16"], // Fri → Mon
  ["2026-11-10", "mon,thu", "2026-11-12"], // Tue → Thu
  ["2026-11-12", "mon,thu", "2026-11-16"], // Thu → Mon
];

for (const [iso, token, expected] of fixtures) {
  const got = nextOccurrenceOnce(iso, rule(token));
  assert(got === expected, `${iso} every:${token} → ${got} (want ${expected})`);
}

assert(parseRecurrenceToken("nope") == null, "reject junk");
assert(parseRecurrenceToken("0day") == null, "reject zero");

console.log("recurrence.selftest: ok");
