/**
 * Run: npx --yes vite-node src/sync/conflict.selftest.ts
 */
import {
  formatSyncConflictGuidance,
  isMarkdownConflictPath,
  isSyncConflictError,
  syncConflictDetail,
  tryMergeNonOverlapping,
} from "./conflict";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(isSyncConflictError("SYNC_CONFLICT: boom"), "prefix");
assert(syncConflictDetail("SYNC_CONFLICT:  hi ") === "hi", "detail");
assert(isMarkdownConflictPath("Daily/2024.md"), "md");
assert(!isMarkdownConflictPath("img.png"), "png");

assert(
  tryMergeNonOverlapping("a\n", "a\n") === "a\n",
  "identical",
);
assert(
  tryMergeNonOverlapping("a\n", "a\nb\n")?.includes("b") === true,
  "subsequence",
);
assert(
  tryMergeNonOverlapping("hello\n", "world\n")?.includes("hello") === true,
  "disjoint",
);
assert(
  tryMergeNonOverlapping("shared\nx\n", "shared\ny\n") === null,
  "overlap null",
);
assert(
  tryMergeNonOverlapping("<<<<<<<\nx\n=======\ny\n>>>>>>>\n", "y\n") === null,
  "markers",
);

const g = formatSyncConflictGuidance(["Line one", "Line two"], "SYNC_CONFLICT: err");
assert(g.includes("Line one") && g.includes("err"), "guidance");

console.log("conflict.selftest: ok");
