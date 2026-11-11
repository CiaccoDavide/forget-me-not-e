/**
 * Run: npx --yes vite-node src/editor/completions/linkContext.selftest.ts
 *
 * Editor completion context (#105): `[[`, `[[Note#`, `#tag`, frontmatter
 * tags/category — and nothing inside code or after `|`.
 */
import {
  canCreate,
  detectCompletion,
  inCode,
  inFrontmatter,
  rankByPrefix,
  wikiInsertText,
  wikiOptions,
} from "./linkContext";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
/** `|` marks the cursor. */
function at(text: string) {
  const pos = text.indexOf("|");
  const doc = text.slice(0, pos) + text.slice(pos + 1);
  return { req: detectCompletion(doc, pos), doc, pos };
}

// --- wiki links
let r = at("See [[me|").req;
assert(r?.kind === "wiki" && r.query === "me", "[[me");
const w = at("See [[me|");
assert(w.req && w.doc.slice(w.req.from, w.pos) === "me", "from points after [[");
assert(at("See [[|").req?.kind === "wiki", "empty [[ lists notes");
assert(at("a [[One]] and [[tw|").req?.kind === "wiki", "second link on the line");
assert(at("a [[One]] tw|").req === null, "closed link does not trigger");
assert(at("![[Emb|").req?.kind === "wiki", "transclusion shares the source");

// --- headings
r = at("See [[Meeting notes#Ac|").req;
assert(r?.kind === "heading" && r.note === "Meeting notes" && r.query === "Ac", "[[Note#Ac");
assert(at("[[Note#|").req?.kind === "heading", "empty heading query");

// --- alias is free text
assert(detectCompletion("[[Note|alias", 12) === null, "after | no completion");
assert(detectCompletion("[[Note#H|alias", 14) === null, "after | with anchor no completion");

// --- tags
r = at("work on #pro|").req;
assert(r?.kind === "tag" && r.query === "pro" && r.hash, "#pro in body");
assert(at("#pro|").req?.kind === "tag", "#pro at line start is a tag");
assert(at("# |").req === null, "heading with a space");
assert(at("#|").req === null, "lone # at line start is a heading being typed");
assert(at("## Ti|").req === null, "## heading");
assert(at("text #|").req?.kind === "tag", "# after a space lists tags");
assert(at("a#b|").req === null, "# inside a word");
assert(at("issue (#12|").req?.kind === "tag", "after an opening bracket");
assert(at("http://x.y/#frag|").req === null, "url fragment");

// --- code
assert(at("```\n[[no|\n```").req === null, "inside a fence");
assert(at("~~~\n#tag|").req === null, "inside a tilde fence");
assert(at("```js\ncode\n```\n[[yes|").req?.kind === "wiki", "after a closed fence");
assert(at("use `[[no|` here").req === null, "inside inline code");
assert(at("use `x` then [[yes|").req?.kind === "wiki", "after inline code");
assert(inCode("```\na", 5) && !inCode("```\na\n```\nb", 11), "inCode");

// --- frontmatter
const fm = "---\ntags: [work, pro|\ncategory: x\n---\n\nbody";
r = at(fm).req;
assert(r?.kind === "tag" && r.query === "pro" && !r.hash, "frontmatter tags list");
r = at("---\ntags: work, ho|\n---\n").req;
assert(r?.kind === "tag" && r.query === "ho", "frontmatter comma list");
r = at("---\ncategory: wo|\n---\n").req;
assert(r?.kind === "category" && r.query === "wo", "frontmatter category");
assert(at("---\ntitle: [[x|\n---\n").req === null, "other frontmatter keys: nothing");
assert(at("---\ntags: a\n---\n\n#pro|").req?.kind === "tag", "body after frontmatter");
assert(inFrontmatter("---\na: 1\n---\nx", 6) && !inFrontmatter("---\na: 1\n---\nx", 13), "inFrontmatter");
assert(!inFrontmatter("no fm\n---\n", 3), "no frontmatter");

// --- options and insert text
const notes = [
  { path: "Meeting notes.md", name: "Meeting notes" },
  { path: "Work/Plan.md", name: "Plan" },
  { path: "Home/Plan.md", name: "Plan" },
  { path: "Projects/Alpha.md", name: "Alpha" },
];
assert(wikiInsertText(notes[0]!, notes) === "Meeting notes", "unique name → name");
assert(wikiInsertText(notes[1]!, notes) === "Plan", "first of a duplicate name resolves by name");
assert(wikiInsertText(notes[2]!, notes) === "Home/Plan", "later duplicate needs its path");
const opts = wikiOptions(notes, "me", "Projects/Alpha.md");
assert(opts[0]?.label === "Meeting notes" && opts[0].insert === "Meeting notes", "fuzzy match first");
assert(!wikiOptions(notes, "", "Projects/Alpha.md").some((o) => o.label === "Alpha"), "current note excluded");
assert(wikiOptions(notes, "plan", null).map((o) => o.insert).sort().join() === "Home/Plan,Plan", "both Plans offered");
assert(wikiOptions(notes, "plan", null).find((o) => o.insert === "Home/Plan")?.detail === "Home", "folder as detail");
assert(canCreate(notes, "New idea") && !canCreate(notes, "plan") && !canCreate(notes, " ") && !canCreate(notes, "work/plan"), "create row");

const tags = [
  { label: "project", count: 3 },
  { label: "process", count: 9 },
  { label: "improve", count: 20 },
  { label: "home", count: 1 },
];
assert(rankByPrefix(tags, "pro").map((t) => t.label).join() === "process,project,improve", "prefix first, then count");
assert(rankByPrefix(tags, "").map((t) => t.label)[0] === "improve", "no query → most used");

console.log("link completion selftest ok");
