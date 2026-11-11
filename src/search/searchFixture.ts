/** Small fixture vault shared by search selftests (#108). Not used by the app. */
import { parseEvents } from "../events/parse";
import type { EventItem } from "../events/types";
import { assembleIndex, indexNote } from "../meta/vaultIndex";
import { parseTasks } from "../tasks/parse";
import type { TaskItem } from "../tasks/types";
import { assembleCorpus, searchDocFromMarkdown } from "./corpus";

export const FIXTURE_NOW = new Date(2026, 5, 15, 12, 0, 0).getTime(); // 15 Jun 2026, local noon
const DAY = 86_400_000;

const FILES: Array<{ path: string; ageDays: number; body: string }> = [
  {
    path: "Projects/Alpha plan.md",
    ageDays: 2,
    body: [
      "---",
      "tags: [work, alpha]",
      "category: work",
      "---",
      "# Alpha plan",
      "Ship the quarterly report for alpha.",
      "- [ ] Draft report @due(2026-06-10)",
      "- [ ] Review budget numbers @due(2026-06-15 18:00)",
      "- [x] Kickoff meeting done",
      "- [ ] Ask Maria for figures @waiting(Maria)",
      "@event(2026-06-16 10:00 Alpha review)",
    ].join("\n"),
  },
  {
    path: "Projects/Beta notes.md",
    ageDays: 40,
    body: [
      "---",
      "tags: [work, beta, archive]",
      "category: work",
      "---",
      "# Beta notes",
      "Old quarterly report draft. See [[Alpha plan]].",
      "- [ ] Archive the repo @due(2026-07-30)",
      "- [ ] Someday idea @defer(2026-09-01)",
    ].join("\n"),
  },
  {
    path: "Home/Garden.md",
    ageDays: 1,
    body: [
      "---",
      "tags: [home]",
      "category: personal",
      "---",
      "# Garden",
      "Plant tomatoes and report the lemon tree.",
      "- [ ] Buy soil",
      "- [ ] Water plants @due(2026-06-18)",
      "@event(2026-06-20 Garden party)",
    ].join("\n"),
  },
  {
    path: "Daily/2026-06-15.md",
    ageDays: 0,
    body: ["# 2026-06-15", "Quick note about the Report Card app.", "- [ ] Call the bank"].join("\n"),
  },
  {
    path: "Inbox.md",
    ageDays: 400,
    body: ["# Inbox", "nothing tagged here", "quarterly", "report"].join("\n"),
  },
];

export function buildSearchFixture() {
  const docs = [];
  const indexed = [];
  const tasks: TaskItem[] = [];
  const events: EventItem[] = [];
  const modifiedMs = new Map<string, number>();
  for (const f of FILES) {
    const name = f.path.replace(/\.md$/, "").split("/").pop()!;
    const entry = { path: f.path, name, modifiedMs: FIXTURE_NOW - f.ageDays * DAY };
    modifiedMs.set(f.path, entry.modifiedMs);
    docs.push(searchDocFromMarkdown(entry as never, f.body));
    indexed.push(indexNote(entry as never, f.body, FILES.map((x) => ({ path: x.path, name: x.path.replace(/\.md$/, "").split("/").pop()! })) as never));
    for (const t of parseTasks(f.body)) tasks.push({ ...t, notePath: f.path });
    for (const e of parseEvents(f.body)) events.push({ ...e, notePath: f.path });
  }
  return { corpus: assembleCorpus(docs), index: assembleIndex(indexed), tasks, events, modifiedMs };
}

export const LEGACY_QUERIES = [
  "report",
  "quarterly report",
  "REPORT",
  "#work",
  "tag:home",
  "#work report",
  "#work #home",
  "is:task",
  "is:task #work",
  "is:task budget",
  "is:event",
  "is:event garden",
  "due:overdue",
  "due:soon",
  "due:later",
  "due:none",
  "is:task due:none",
  "alpha",
  "Garden",
  "zzz-nothing",
  "due:bogus",
  "#",
  "bank",
];
