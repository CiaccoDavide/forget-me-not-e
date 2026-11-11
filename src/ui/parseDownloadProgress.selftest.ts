/**
 * Run: npx vite-node src/ui/parseDownloadProgress.selftest.ts
 */
import { parseDownloadProgress } from "./parseDownloadProgress";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(parseDownloadProgress(null) === null, "empty");
const a = parseDownloadProgress("Downloading… 12.5 MB / 50 MB");
assert(a && a.ratio != null && Math.abs(a.ratio - 0.25) < 0.001, "mb pair");
const b = parseDownloadProgress("45%");
assert(b && b.ratio != null && Math.abs(b.ratio - 0.45) < 0.001, "pct");
const c = parseDownloadProgress("Starting…");
assert(c && c.ratio === null, "indeterminate");

console.log("parseDownloadProgress.selftest: ok");
