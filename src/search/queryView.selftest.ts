/**
 * Run: npx --yes vite-node src/search/queryView.selftest.ts
 *
 * tmn-query views (#109): option parsing, table / count / tasks / grouping
 * / sort / limit, and static export.
 */
import { freezeClock } from "./fixedClock";
import { blockToMarkdown, parseQueryFence, runQueryBlock, type QueryExportLabels } from "./queryView";
import { FIXTURE_NOW, buildSearchFixture } from "./searchFixture";
import { expandTmnQueryFences, runTmnQuery } from "./tmnQuery";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

freezeClock(FIXTURE_NOW);
const f = buildSearchFixture();
const data = { corpus: f.corpus, index: f.index, tasks: f.tasks, events: f.events };

// --- option parsing
let p = parseQueryFence("is:task due:overdue");
assert(!p.hasOptions && p.query === "is:task due:overdue" && p.options.view === "list" && p.errors.length === 0, "plain body = query");
p = parseQueryFence("view: table\ncolumns: title, tags, modified\nsort: modified desc\nlimit: 20\npath:Projects/ -#archive");
assert(p.hasOptions && p.options.view === "table" && same(p.options.columns, ["title", "tags", "modified"]), "view + columns");
assert(same(p.options.sort, { key: "modified", desc: true }) && p.options.limit === 20 && p.query === "path:Projects/ -#archive", "sort, limit, query");
p = parseQueryFence("View: TASKS\nGroup: Due\n\nis:task");
assert(p.options.view === "tasks" && p.options.group === "due" && p.query === "is:task", "case-insensitive keys, blank line ok");
p = parseQueryFence("limit: 500\nreport");
assert(p.options.limit === 80, "limit capped at 80");
p = parseQueryFence("view: chart\nsort: size\ncolumns: title, nope\ngroup: x\nlimit: -1\nreport");
assert(same(p.errors.map((e) => e.key), ["view", "sort", "columns", "group", "limit"]) && p.query === "report", "bad options reported, query kept");
assert(p.options.view === "list", "bad view falls back to list");
// A search token that merely looks like key:value is not an option.
p = parseQueryFence("path:Projects/ report");
assert(!p.hasOptions && p.query === "path:Projects/ report", "path: is query syntax");
// Options only count at the top.
p = parseQueryFence("report\nview: table");
assert(!p.hasOptions && p.query === "report view: table", "option lines must come first");

// --- body-only fences are unchanged
const legacy = runTmnQuery("report", data);
const block = runQueryBlock("report", data);
assert(same(block.rows.map((r) => r.hit), legacy.hits) && block.capped === legacy.capped, "list view = old result");
const md = "```tmn-query\nis:task due:overdue\n```\n";
assert(expandTmnQueryFences(md, data).includes("**Query:** `is:task due:overdue`"), "export of a plain fence unchanged");

// --- count
let r = runQueryBlock("view: count\nis:task", data);
assert(r.error === null && r.total === 8 && !r.capped, "count of open tasks");
assert(runQueryBlock("view: count\ndue:overdue", data).total === 1, "count overdue");

// --- tasks view: only tasks, sorted by due, grouped
r = runQueryBlock("view: tasks\nsort: due\n#work", data);
assert(r.rows.every((x) => x.task != null), "tasks view keeps only tasks");
assert(same(r.rows.map((x) => x.title), ["Draft report", "Review budget numbers", "Archive the repo", "Ask Maria for figures", "Someday idea"]), "sorted by due, undated last");
r = runQueryBlock("view: tasks\nsort: due desc\n#work", data);
assert(r.rows[0]!.title === "Archive the repo" && r.rows[r.rows.length - 1]!.dueIso === null, "desc keeps undated last");
r = runQueryBlock("view: tasks\ngroup: note\nis:task", data);
assert(r.groups?.map((g) => g.label).join() === [...new Set(r.rows.map((x) => x.hit.path.replace(/\.md$/, "")))].join(), "group by note");
r = runQueryBlock("view: tasks\ngroup: due\nis:task", data);
assert(r.groups![r.groups!.length - 1]!.label === "" && r.groups![0]!.label === "2026-06-10", "group by due day, undated last");
r = runQueryBlock("view: tasks\nis:done", data);
assert(r.rows.length === 1 && r.rows[0]!.task!.checked, "done tasks");

// --- table: one row per note, columns, sort by modified
r = runQueryBlock("view: table\ncolumns: title, tags, category, modified\nsort: modified desc\nreport -path:Daily", data);
assert(new Set(r.rows.filter((x) => !x.task).map((x) => x.hit.path)).size === r.rows.filter((x) => !x.task).length, "one row per note");
const notesOnly = r.rows.filter((x) => !x.task).map((x) => x.hit.path);
assert(notesOnly[0] === "Home/Garden.md" && notesOnly[notesOnly.length - 1] === "Inbox.md", "newest first");
r = runQueryBlock("view: table\nsort: title\nlimit: 2\npath:Projects/", data);
assert(r.rows.length === 2 && r.capped && r.total > 2, "limit applies after sort and reports capping");

// --- empty / invalid
assert(runQueryBlock("view: table\n", data).error === "empty", "options without a query = empty");
r = runQueryBlock("view: nope\nreport", data);
assert(r.error === null && r.optionErrors.length === 1 && r.rows.length > 0, "bad option still renders results");

// --- export
const labels: QueryExportLabels = {
  none: "None",
  noMatches: "no matches",
  capped: (n) => `Showing first ${n} results.`,
  column: (c) => c.toUpperCase(),
  optionError: (e) => `Unknown ${e.key}: ${e.value}`,
};
let out = blockToMarkdown(runQueryBlock("view: count\nis:task", data), labels);
assert(out.trim() === "**8** — `is:task`", "count exports as plain text");
out = blockToMarkdown(runQueryBlock("view: table\ncolumns: title, due\nsort: due\nis:task #work", data), labels);
assert(out.includes("| TITLE | DUE |") && out.includes("| --- | --- |") && out.includes("| Draft report | 2026-06-10 |"), "table export");
out = blockToMarkdown(runQueryBlock("view: tasks\ngroup: note\nis:task path:Home", data), labels);
assert(out.includes("**Home/Garden**") && out.includes("- [ ] Buy soil — `Home/Garden.md`") && out.includes("- [ ] Water plants · 2026-06-18"), "tasks export with groups");
out = blockToMarkdown(runQueryBlock("view: chart\nreport", data), labels);
assert(out.includes("> Unknown view: chart"), "option errors appear in the export");
out = blockToMarkdown(runQueryBlock("view: table\nzzz-nothing", data), labels);
assert(out.includes("_no matches_"), "empty table export");
// A cell containing a pipe does not break the table.
assert(blockToMarkdown({ ...runQueryBlock("view: table\ncolumns: title\nis:task path:Home", data), rows: [{ ...runQueryBlock("view: table\nis:task path:Home", data).rows[0]!, title: "a | b" }] }, labels).includes("a \\| b"), "pipes escaped");

// Through the fence expander.
const viaFence = expandTmnQueryFences("```tmn-query\nview: count\nis:task\n```\n", data);
assert(viaFence.includes("**8**"), "expandTmnQueryFences handles option fences");

console.log("query view selftest ok");
