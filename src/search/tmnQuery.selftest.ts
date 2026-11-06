/**
 * Small assert selftest for tmn-query helpers.
 * Run: npx --yes vite-node src/search/tmnQuery.selftest.ts
 */
import { dueUrgency } from "../tasks/parse";
import type { TaskItem } from "../tasks/types";
import type { VaultIndex } from "../meta/types";
import type { SearchCorpus } from "./types";
import {
  expandTmnQueryFences,
  isEmptySearchQuery,
  runTmnQuery,
  splitQueryBlocks,
} from "./tmnQuery";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const md = [
  "# Dash",
  "",
  "```tmn-query",
  "is:task due:overdue",
  "```",
  "",
  "tail",
].join("\n");

const segs = splitQueryBlocks(md);
assert(segs.length === 3, `expected 3 segments, got ${segs.length}`);
assert(segs[0]?.type === "markdown", "seg0 markdown");
assert(segs[1]?.type === "query", "seg1 query");
assert(segs[1]?.type === "query" && segs[1].query === "is:task due:overdue", "query text");
assert(segs[2]?.type === "markdown" && segs[2].text.includes("tail"), "seg2 tail");

assert(isEmptySearchQuery(""), "empty string");
assert(isEmptySearchQuery("   "), "whitespace");
assert(!isEmptySearchQuery("is:task"), "is:task not empty");
assert(!isEmptySearchQuery("#work"), "tag not empty");

const yesterday = new Date();
yesterday.setDate(yesterday.getDate() - 2);
yesterday.setHours(12, 0, 0, 0);

const task: TaskItem = {
  taskIndex: 0,
  lineIndex: 3,
  checked: false,
  line: `- [ ] Pay rent @due(${yesterday.toISOString().slice(0, 10)})`,
  text: `Pay rent @due(${yesterday.toISOString().slice(0, 10)})`,
  label: "Pay rent",
  due: yesterday,
  dueIso: yesterday.toISOString().slice(0, 10),
  recurrence: null,
  waitingFor: null,
  deferIso: null,
  defer: null,
  notePath: "Work/bills.md",
};

assert(dueUrgency(task.due) === "overdue", "fixture should be overdue");

const corpus: SearchCorpus = {
  docs: [
    {
      path: "Work/bills.md",
      name: "bills",
      lines: ["# Bills", "", task.line, ""],
    },
  ],
  byPath: new Map(),
};
corpus.byPath.set("Work/bills.md", corpus.docs[0]!);

const index: VaultIndex = {
  notes: [
    {
      path: "Work/bills.md",
      name: "bills",
      tags: [],
      tagKeys: [],
      category: null,
      wikiTargets: [],
      wikiPaths: [],
    },
  ],
  byPath: new Map(),
  tags: [],
  categories: [],
  edges: [],
};
index.byPath.set("Work/bills.md", index.notes[0]!);

const { hits, error } = runTmnQuery("is:task due:overdue", {
  corpus,
  index,
  tasks: [task],
});
assert(error === null, "no error");
assert(hits.length === 1, `expected 1 overdue hit, got ${hits.length}`);
assert(hits[0]?.path === "Work/bills.md", "hit path");
assert(hits[0]?.lineIndex === 3, "hit line");

const emptyRun = runTmnQuery("", { corpus, index, tasks: [task] });
assert(emptyRun.error === "empty", "empty query error");

const expanded = expandTmnQueryFences(md, {
  corpus,
  index,
  tasks: [task],
});
assert(!expanded.includes("```tmn-query"), "fence removed");
assert(expanded.includes("Pay rent") || expanded.includes("bills"), "list content");
assert(expanded.includes("Work/bills.md"), "path in snapshot");

console.log("tmnQuery.selftest: ok");
