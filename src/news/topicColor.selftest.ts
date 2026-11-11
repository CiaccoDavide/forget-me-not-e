/**
 * Run: npx vite-node src/news/topicColor.selftest.ts
 */
import { topicChipStyle, topicHue } from "./topicColor";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(topicHue("tech") === topicHue("TECH"), "case-insensitive");
assert(topicHue("world") !== topicHue("tech"), "known topics differ");
assert(topicHue("world") === 210, "world hue");
assert(topicHue("xyz-unknown") === topicHue("xyz-unknown"), "stable hash");
const style = topicChipStyle("ai");
assert(style.background.includes("hsl"), "chip style");

console.log("topicColor.selftest: ok");
