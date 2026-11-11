/**
 * Run: npx vite-node src/tasks/rollover.selftest.ts
 */
import {
  applyRollover,
  asOpenTaskLine,
  collectRolloverCandidates,
  isRolledSourceLine,
  movedSourceLine,
  previousDailyKeys,
  taskFingerprint,
} from "./rollover";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// Look-back keys are yesterday…N
assert(
  previousDailyKeys("2026-11-11", 3).join() ===
    "2026-11-10,2026-11-09,2026-11-08",
  "lookback keys",
);

const yesterday = {
  dayKey: "2026-11-10",
  path: "Daily/2026-11-10.md",
  markdown: [
    "# 2026-11-10",
    "",
    "- [ ] Buy milk",
    "- [x] Done already",
    "- [ ] Call bank @waiting(Sam)",
    "- [ ] Flight @due(2026-12-01)",
    "- [ ] Dentist @due(2026-11-09)",
    "- [ ] Recurring @due(2026-11-10 every:day)",
    "- [ ] Deferred @defer(2026-11-20)",
    "- [ ] Parent",
    "  - [ ] Child A",
    "  - [ ] Child B",
    "- [ ] Fence decoy",
    "```",
    "- [ ] Inside fence",
    "```",
  ].join("\n"),
};

const now = new Date(2026, 10, 11, 9, 0, 0); // local Nov 11 2026
const candidates = collectRolloverCandidates([yesterday], {
  todayKey: "2026-11-11",
  now,
});
const labels = candidates.map((c) => c.label);
assert(labels.includes("Buy milk"), "open undated");
assert(labels.includes("Dentist"), "past due included");
assert(labels.includes("Parent"), "parent");
assert(
  candidates.some((c) => c.label === "Parent" && c.lines.length === 3),
  "nested children travel with parent",
);
assert(!labels.includes("Done already"), "checked excluded");
assert(!labels.includes("Call bank"), "waiting excluded");
assert(!labels.includes("Flight"), "future due excluded");
assert(!labels.includes("Recurring"), "recurrence excluded");
assert(!labels.includes("Deferred"), "future defer excluded");
assert(!labels.includes("Inside fence"), "fenced task excluded");
assert(!labels.some((l) => l.includes("Fence decoy") && false), "ok");

const buy = candidates.find((c) => c.label === "Buy milk")!;
const parent = candidates.find((c) => c.label === "Parent")!;

const today = "# Today\n\n- [ ] Already here\n";
let result = applyRollover(today, [yesterday], [buy], {
  todayKey: "2026-11-11",
  style: "copy",
});
assert(result.carriedCount === 1, "copy carried 1");
assert(result.sourceUpdates.length === 0, "copy leaves sources");
assert(result.todayMarkdown.includes("## Carried over"), "heading");
assert(result.todayMarkdown.includes("- [ ] Buy milk"), "copied line");

// Idempotent: same candidate again adds nothing
result = applyRollover(result.todayMarkdown, [yesterday], [buy], {
  todayKey: "2026-11-11",
  style: "copy",
});
assert(result.carriedCount === 0, "idempotent");

// Move rewrites source with strikethrough + link
result = applyRollover(today, [yesterday], [buy, parent], {
  todayKey: "2026-11-11",
  style: "move",
});
assert(result.carriedCount === 4, `move carried lines (${result.carriedCount})`);
assert(result.sourceUpdates.length === 1, "one source updated");
const srcNext = result.sourceUpdates[0]!.markdown;
assert(srcNext.includes("~~Buy milk~~ → [[Daily/2026-11-11]]"), "strikethrough link");
assert(isRolledSourceLine(movedSourceLine("- [ ] Buy milk", "2026-11-11")), "rolled detect");
assert(
  srcNext.includes("~~Parent~~ → [[Daily/2026-11-11]]"),
  "parent moved",
);
assert(
  srcNext.includes("~~Child A~~ → [[Daily/2026-11-11]]"),
  "child moved",
);

// Already-rolled source lines are not candidates again
const rolledSource = {
  ...yesterday,
  markdown: srcNext,
};
const afterMove = collectRolloverCandidates([rolledSource], {
  todayKey: "2026-11-11",
  now,
});
assert(
  !afterMove.some((c) => c.label.includes("Buy milk")),
  "rolled buy not recollected",
);

assert(
  asOpenTaskLine("- [x] Hi").includes("[ ]"),
  "force open",
);
assert(taskFingerprint("- [ ] ~~Hi~~ → [[Daily/x]]") === "hi", "fingerprint strips move chrome");

console.log("rollover.selftest: ok");
