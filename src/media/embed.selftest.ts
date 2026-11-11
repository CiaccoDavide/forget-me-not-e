/**
 * Run: npx vite-node src/media/embed.selftest.ts
 * Image alt width hint (#125).
 */
import { parseImageAltWidth } from "./embed";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(parseImageAltWidth("shot|400").alt === "shot", "alt stripped");
assert(parseImageAltWidth("shot|400").widthPx === 400, "width");
assert(parseImageAltWidth("a |b|320").alt === "a |b", "inner pipes kept");
assert(parseImageAltWidth("a |b|320").widthPx === 320, "width after pipes");
assert(parseImageAltWidth("plain").widthPx === null, "no width");
assert(parseImageAltWidth("x|12").widthPx === null, "too small");
assert(parseImageAltWidth("x|99999").widthPx === null, "too large / 5 digits");
assert(parseImageAltWidth("").alt === "" && parseImageAltWidth("").widthPx === null, "empty");

console.log("embed.selftest: ok");
