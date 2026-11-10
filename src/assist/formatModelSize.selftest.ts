/**
 * Run: npx vite-node src/assist/formatModelSize.selftest.ts
 * Model picker sizes (#73).
 */
import { formatModelSize } from "./api";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
assert(formatModelSize(532_517_120) === "508 MB", formatModelSize(532_517_120));
assert(formatModelSize(22_134_528_992) === "20.6 GB", formatModelSize(22_134_528_992));
assert(formatModelSize(null) === "" && formatModelSize(0) === "", "empty");
console.log("formatModelSize.selftest: ok");
