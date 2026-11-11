/**
 * Run: npx vite-node src/app/onboarding/checklist.selftest.ts
 */
import {
  allStepsDone,
  hasResolvingWikiLink,
  progressFromSignals,
} from "./checklist";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const empty = progressFromSignals({
  noteCount: 0,
  hasResolvingWiki: false,
  hasDueTask: false,
  usedCommands: false,
  hasBackupOrSync: false,
});
assert(!allStepsDone(empty), "empty");
assert(!empty.write, "no write");

const full = progressFromSignals({
  noteCount: 2,
  hasResolvingWiki: true,
  hasDueTask: true,
  usedCommands: true,
  hasBackupOrSync: true,
});
assert(allStepsDone(full), "full");

const notes = [
  { path: "Welcome.md", name: "Welcome" },
  { path: "Inbox.md", name: "Inbox" },
];
assert(
  hasResolvingWikiLink(
    [{ path: "Welcome.md", lines: ["See [[Inbox]]"] }],
    notes,
  ),
  "resolving wiki",
);
assert(
  !hasResolvingWikiLink(
    [{ path: "Welcome.md", lines: ["See [[Missing]]"] }],
    notes,
  ),
  "broken wiki",
);
assert(
  !hasResolvingWikiLink(
    [{ path: "Welcome.md", lines: ["Self [[Welcome]]"] }],
    notes,
  ),
  "self wiki",
);

console.log("onboarding/checklist.selftest: ok");
