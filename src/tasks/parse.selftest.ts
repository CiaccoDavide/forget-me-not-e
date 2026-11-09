/**
 * Run: npx --yes vite-node src/tasks/parse.selftest.ts
 *
 * Task parsing and write-back by index (#55): the index a task gets from
 * parseTasks must toggle that same line, including around code fences.
 */
import { parseTasks, toggleTaskAt } from "./parse";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const md = [
  "# Plan",
  "- [ ] first",
  "  - [x] nested done",
  "```",
  "- [ ] inside a code fence",
  "```",
  "- [ ] after fence @due(2026-01-05)",
].join("\n");

const tasks = parseTasks(md, "plan.md");
const titles = tasks.map((t) => t.text);
assert(!titles.some((t) => t.includes("inside a code fence")), `fence task parsed: ${titles}`);

// Toggling each parsed task must change exactly its own line.
tasks.forEach((task, i) => {
  const next = toggleTaskAt(md, i).split("\n");
  const before = md.split("\n");
  const changed = before.map((l, j) => (l !== next[j] ? j : -1)).filter((j) => j >= 0);
  assert(changed.length === 1, `task ${i} changed ${changed.length} lines`);
  assert(changed[0] === task.lineIndex, `task ${i} toggled line ${changed[0]}, expected ${task.lineIndex}`);
});

// Recurring tasks advance one step (never into the past) and stay open.
const rec = "- [ ] water plants @due(2099-01-05 every:week)";
const advanced = toggleTaskAt(rec, 0);
assert(advanced.startsWith("- [ ]") && advanced.includes("@due(2099-01-12 every:week)"), advanced);

console.log("tasks/parse.selftest: ok");
