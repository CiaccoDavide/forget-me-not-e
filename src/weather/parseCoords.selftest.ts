/**
 * Run: npx vite-node src/weather/parseCoords.selftest.ts
 */
import {
  formatCoordsLabel,
  parseCoordNumber,
  parseCoordPair,
} from "./parseCoords";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const a = parseCoordPair("45.4642, 9.1900");
assert(a.ok && Math.abs(a.value.latitude - 45.4642) < 1e-6, "comma pair lat");
assert(a.ok && Math.abs(a.value.longitude - 9.19) < 1e-6, "comma pair lon");

const b = parseCoordPair("45.46° N, 9.19° E");
assert(b.ok && b.value.latitude > 0 && b.value.longitude > 0, "NSEW");

const c = parseCoordPair("45.46 S, 9.19 W");
assert(c.ok && c.value.latitude < 0 && c.value.longitude < 0, "SW");

assert(parseCoordPair("").ok === false, "empty");
assert(parseCoordPair("not coords").ok === false, "junk");
assert(parseCoordPair("95, 10").ok === false, "lat range");
assert(parseCoordPair("10, 200").ok === false, "lon range");

const lat = parseCoordNumber("45.5", "lat");
assert(lat.ok && lat.value === 45.5, "lat field");
assert(parseCoordNumber("91", "lat").ok === false, "lat field range");
assert(parseCoordNumber("", "lon").ok === false, "lon empty");

assert(formatCoordsLabel(45.4642, 9.19001) === "45.4642, 9.1900", "label");

console.log("parseCoords.selftest: ok");
