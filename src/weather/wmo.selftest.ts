/**
 * Run: npx vite-node src/weather/wmo.selftest.ts
 * WMO weather code mapper (#99).
 */
import { weatherCondition } from "./wmo";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(weatherCondition(0).icon === "clear", "0 clear");
assert(weatherCondition(2).labelKey === "weather.condition.mostlyClear", "2 mostly clear");
assert(weatherCondition(3).labelKey === "weather.condition.overcast", "3 overcast");
assert(weatherCondition(61).icon === "rain", "61 rain");
assert(weatherCondition(95).icon === "thunder", "95 thunder");
assert(weatherCondition(999).icon === "unknown", "unknown code");
assert(weatherCondition(Number.NaN).icon === "unknown", "NaN unknown");

console.log("wmo.selftest: ok");
