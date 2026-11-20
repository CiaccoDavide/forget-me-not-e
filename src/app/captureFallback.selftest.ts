/**
 * Run: npx vite-node src/app/captureFallback.selftest.ts
 * Quick capture asks for text when the clipboard can't be read (#193).
 */
import { shouldPromptForCapture } from "./captureFallback";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const EMPTY = "Clipboard is empty";
assert(shouldPromptForCapture("Clipboard is empty — copy text first", EMPTY), "empty clipboard → prompt");
assert(shouldPromptForCapture("not available on this platform", EMPTY), "Android: no clipboard API → prompt");
assert(shouldPromptForCapture("Error: Not available on this platform (clipboard)", EMPTY), "case-insensitive");
assert(!shouldPromptForCapture("No vault open", EMPTY), "real errors still surface");
assert(!shouldPromptForCapture("", EMPTY), "empty message isn't a fallback");
console.log("captureFallback.selftest: ok");
