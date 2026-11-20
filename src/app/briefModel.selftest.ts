/**
 * Run: npx vite-node src/app/briefModel.selftest.ts
 * Short phone title date for the Morning brief (#196).
 */
import { briefShortDay } from "./briefModel";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const en = briefShortDay("2026-11-20", "en");
assert(en === "Fri, Nov 20", en);
const it = briefShortDay("2026-11-20", "it");
assert(/ven/i.test(it) && it.includes("20") && /nov/i.test(it), it);
// Local calendar day, not UTC midnight shifted into the previous day.
assert(briefShortDay("2026-01-01", "en") === "Thu, Jan 1", briefShortDay("2026-01-01", "en"));
// Malformed keys fall back to the raw key; a bad locale falls back to the default.
assert(briefShortDay("nope", "en") === "nope", "malformed");
assert(briefShortDay("2026-11-20", "xx-invalid-!!").length > 0, "bad locale");

console.log("briefModel.selftest: ok");
