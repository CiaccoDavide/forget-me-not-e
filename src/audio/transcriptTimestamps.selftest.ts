/**
 * Run: npx vite-node src/audio/transcriptTimestamps.selftest.ts
 */
import {
  formatTimestampBracket,
  parseTimestampToken,
  segmentsToTranscriptMarkdown,
} from "./transcriptTimestamps";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(parseTimestampToken("[00:00]") === 0, "0");
assert(parseTimestampToken("[01:30]") === 90, "1:30");
assert(parseTimestampToken("[1:05:09]") === 3909, "1h");
assert(parseTimestampToken("[99:99]") === null, "bad");
assert(parseTimestampToken("00:00") === null, "needs brackets");

assert(formatTimestampBracket(0) === "[00:00]", "fmt0");
assert(formatTimestampBracket(90_000) === "[01:30]", "fmt90");
assert(formatTimestampBracket(3_609_000) === "[1:00:09]", "fmt1h");

const md = segmentsToTranscriptMarkdown([
  { startMs: 0, text: "Hello" },
  { startMs: 12_500, text: "  world  " },
  { startMs: 60_000, text: "" },
]);
assert(md === "[00:00] Hello\n\n[00:12] world", `md got ${JSON.stringify(md)}`);

console.log("transcriptTimestamps.selftest: ok");
