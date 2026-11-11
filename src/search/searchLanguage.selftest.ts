/**
 * Run: npx --yes vite-node src/search/searchLanguage.selftest.ts
 *
 * Search language (#108): every query that worked before returns the same
 * hits (snapshot taken from the old implementation), and the new operators
 * do what the syntax help says.
 */
import { readFileSync } from "node:fs";
import { searchUnified } from "./corpus";
import { freezeClock } from "./fixedClock";
import {
  isEmptyQuery,
  parseSearchAlternatives,
  parseSearchQuery,
  splitAlternatives,
  tokenize,
} from "./query";
import { FIXTURE_NOW, LEGACY_QUERIES, buildSearchFixture } from "./searchFixture";
import { runTmnQuery } from "./tmnQuery";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

freezeClock(FIXTURE_NOW);
const f = buildSearchFixture();
const run = (q: string) => searchUnified(f.corpus, f.index, f.tasks, q, 80, f.events);
const paths = (q: string) => [...new Set(run(q).map((h) => h.path))].sort();
const names = (q: string) => run(q).map((h) => h.name).sort();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// --- 1. legacy queries: identical hits, order and scores
const legacy = JSON.parse(readFileSync("src/search/legacyHits.fixture.json", "utf8")) as Record<string, string[]>;
// `#a #b` used to keep only the last tag; it now means both (the one intended change).
const CHANGED = new Set(["#work #home"]);
for (const q of LEGACY_QUERIES) {
  if (CHANGED.has(q)) continue;
  const got = searchUnified(f.corpus, f.index, f.tasks, q, 80, f.events).map(
    (h) => `${h.score}|${h.path}|${h.lineIndex}|${h.name}|${h.snippet}`,
  );
  assert(same(got, legacy[q]), `legacy query "${q}" changed:\n${JSON.stringify(got, null, 1)}\nwas\n${JSON.stringify(legacy[q], null, 1)}`);
}
assert(Object.keys(legacy).length === LEGACY_QUERIES.length, "snapshot covers every legacy query");

// --- 2. parser
assert(same(tokenize('a "b c" -"d e" f').map((t) => [t.text, t.quoted, t.negated]), [["a", false, false], ["b c", true, false], ["d e", true, true], ["f", false, false]]), "tokenize");
const p = parseSearchQuery('report "lemon tree" #work #alpha -#archive -draft path:Projects/ -path:Home category:work modified:7d is:open due:week');
assert(p.text === "report" && same(p.phrases, ["lemon tree"]), "text + phrase");
assert(same(p.tags, ["work", "alpha"]) && p.tag === "work" && same(p.notTags, ["archive"]), "tags");
assert(same(p.notText, ["draft"]) && same(p.paths, ["Projects/"]) && same(p.notPaths, ["Home"]), "negation + paths");
assert(p.category === "work" && same(p.modified, { kind: "within", days: 7 }), "category + modified");
assert(p.taskState === "open" && p.dueOn === "week", "task state + due");
assert(same(parseSearchQuery("modified:>2026-01-01").modified, { kind: "after", dayKey: "2026-01-01" }), "modified after");
assert(same(parseSearchQuery("modified:<2026-01-01").modified, { kind: "before", dayKey: "2026-01-01" }), "modified before");
assert(same(parseSearchQuery("modified:2w").modified, { kind: "within", days: 14 }), "modified weeks");
assert(parseSearchQuery("due:2026-06-18").dueOn === "2026-06-18", "due date");
assert(parseSearchQuery("folder:Home").paths[0] === "Home", "folder: alias");
// Unknown key:value and odd tokens stay plain text.
for (const q of ["foo:bar", "modified:soon", "due:bogus", "is:nothing", "-", "--", "path:", "category:"]) {
  assert(parseSearchQuery(q).text === q, `"${q}" is plain text`);
}
assert(same(splitAlternatives('a OR b c OR "x OR y"'), ["a", "b c", '"x OR y"']), "OR split respects quotes");
assert(same(splitAlternatives("a or b"), ["a or b"]), "lowercase or is text");
assert(parseSearchAlternatives("#work OR #home").length === 2, "alternatives parsed");
assert(isEmptyQuery("") && isEmptyQuery("  ") && isEmptyQuery("OR") && !isEmptyQuery("-#x") && !isEmptyQuery("path:a"), "empty detection");

// --- 3. operators on the fixture
assert(paths("#work #alpha").join() === "Projects/Alpha plan.md", "#a #b needs both tags");
assert(paths("#work #home").length === 0, "no note has both");
assert(paths("#work -#archive").join() === "Projects/Alpha plan.md", "-#tag excludes");
assert(paths("report -quarterly").join() === "Daily/2026-06-15.md,Home/Garden.md", "-term excludes notes containing it");
assert(paths('"quarterly report"').join() === "Projects/Alpha plan.md,Projects/Beta notes.md", "exact phrase");
assert(paths("quarterly report").join() === paths('"quarterly report"').join(), "unquoted words are still one phrase");
assert(paths('"quarterly" "tree"').length === 0 && paths('"report" "lemon tree"').join() === "Home/Garden.md", "several phrases all required");
assert(paths("path:Projects/").join() === "Projects/Alpha plan.md,Projects/Beta notes.md", "path prefix");
assert(paths("path:projects/ report").join() === "Projects/Alpha plan.md,Projects/Beta notes.md", "path is case-insensitive, with text");
assert(paths("report -path:Projects").join() === "Daily/2026-06-15.md,Home/Garden.md,Inbox.md", "-path");
assert(paths("category:personal").join() === "Home/Garden.md", "category");
assert(paths("category:WORK -#archive").join() === "Projects/Alpha plan.md", "category is case-insensitive");
assert(paths("modified:7d").join() === "Daily/2026-06-15.md,Home/Garden.md,Projects/Alpha plan.md", "modified within");
assert(paths("modified:<2026-01-01").join() === "Inbox.md", "modified before");
assert(paths("modified:>2026-06-01 #work").join() === "Projects/Alpha plan.md", "modified after + tag");
// Docs without a modification time fall back to the context map, else no match.
const bare = { ...f.corpus, docs: f.corpus.docs.map((d) => ({ ...d, modifiedMs: null })) };
const bareCorpus = { docs: bare.docs, byPath: new Map(bare.docs.map((d) => [d.path, d])) };
assert(searchUnified(bareCorpus, f.index, f.tasks, "modified:7d", 80, f.events).length === 0, "modified: without times matches nothing");
assert(
  searchUnified(bareCorpus, f.index, f.tasks, "modified:7d", 80, f.events, { modifiedMs: f.modifiedMs }).length > 0,
  "modified: uses the context map as a fallback",
);

// tasks
assert(same(names("is:done"), ["Kickoff meeting done"]), "is:done lists checked tasks only");
assert(names("is:open").length === names("is:task").length && !names("is:open").includes("Kickoff meeting done"), "is:open = open tasks");
assert(same(names("is:waiting"), ["Ask Maria for figures"]), "is:waiting");
assert(same(names("is:deferred"), ["Someday idea"]), "is:deferred");
assert(same(names("due:today"), ["Review budget numbers"]), "due:today");
assert(same(names("due:week"), ["Review budget numbers", "Water plants"]), "due:week = today through 7 days");
assert(same(names("due:2026-07-30"), ["Archive the repo"]), "due on a date");
assert(same(names("is:task path:Home"), ["Buy soil", "Water plants"]), "tasks scoped by path");
assert(same(names("is:task -#archive #work"), ["Ask Maria for figures", "Draft report", "Review budget numbers"]), "tasks with negated tag");

// OR
assert(paths("category:personal OR path:Daily").join() === "Daily/2026-06-15.md,Home/Garden.md", "OR merges alternatives");
assert(run("report OR report").length === run("report").length, "OR de-duplicates");
assert(same(names("is:waiting OR is:deferred"), ["Ask Maria for figures", "Someday idea"]), "OR across task states");

// tmn-query takes the same syntax with no extra work
const tq = runTmnQuery("path:Projects/ -#archive", { corpus: f.corpus, index: f.index, tasks: f.tasks, events: f.events });
assert(tq.error === null && tq.hits.some((h) => h.path === "Projects/Alpha plan.md") && !tq.hits.some((h) => h.path.includes("Beta")), "tmn-query uses the new syntax");
assert(runTmnQuery("  ", { corpus: f.corpus, index: f.index, tasks: f.tasks }).error === "empty", "empty query still reported");

console.log("search language selftest ok");
