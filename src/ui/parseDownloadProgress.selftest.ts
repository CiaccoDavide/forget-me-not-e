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

const tts = parseDownloadProgress("vits-piper-en_US-amy-low 3072000 / 12288000");
assert(tts && tts.ratio != null && Math.abs(tts.ratio - 0.25) < 0.001, "unitless voice");
const lex = parseDownloadProgress("Lexicon 512 / 2048");
assert(lex && lex.ratio != null && Math.abs(lex.ratio - 0.25) < 0.001, "unitless lexicon");
const zeroTotal = parseDownloadProgress("foo 100 / 0");
assert(zeroTotal && zeroTotal.ratio === null, "zero total stays indeterminate");
const assist = parseDownloadProgress("Downloading Qwen… 30% (1.2 MB/s)");
assert(assist && assist.ratio != null && Math.abs(assist.ratio - 0.3) < 0.001, "assist pct");
const whisper = parseDownloadProgress("Downloading model… 35 MB / 142 MB");
assert(whisper && whisper.ratio != null && Math.abs(whisper.ratio - 35 / 142) < 0.001, "whisper mb");

console.log("parseDownloadProgress.selftest: ok");
