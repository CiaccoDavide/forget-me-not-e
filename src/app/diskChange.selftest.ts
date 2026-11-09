/**
 * Run: npx --yes vite-node src/app/diskChange.selftest.ts
 *
 * External-change handling for the open note (#46): decide by content, not by
 * a time window, so our own write echoes are ignored and real changes are not.
 */
import { diskChangeAction, mergeChangedPaths } from "./diskChange";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// Disk equals the editor → nothing to do.
assert(diskChangeAction({ dirty: false, editorText: "A", diskText: "A", lastWritten: undefined }) === "ignore", "same text");
assert(diskChangeAction({ dirty: true, editorText: "AB", diskText: "AB", lastWritten: "A" }) === "ignore", "same text dirty");

// Echo of our own earlier write while the user kept typing → ignore.
assert(diskChangeAction({ dirty: true, editorText: "AB", diskText: "A", lastWritten: "A" }) === "ignore", "own echo while dirty");

// Real external change right after our save (the old 1 s window hid this).
assert(diskChangeAction({ dirty: false, editorText: "A", diskText: "pulled", lastWritten: "A" }) === "reload", "external change, clean");
assert(diskChangeAction({ dirty: true, editorText: "AB", diskText: "pulled", lastWritten: "A" }) === "conflict", "external change, dirty");
assert(diskChangeAction({ dirty: false, editorText: "A", diskText: "B", lastWritten: undefined }) === "reload", "never written by us");

// Debounce keeps every path seen in the window, not just the last event's.
const merged = mergeChangedPaths(new Set(["/v/a.md"]), ["/v/b.md", "/v/a.md"]);
assert(merged.size === 2 && merged.has("/v/a.md") && merged.has("/v/b.md"), "union of paths");

console.log("diskChange.selftest: ok");
