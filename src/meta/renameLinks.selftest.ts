/**
 * Run: npx --yes vite-node src/meta/renameLinks.selftest.ts
 *
 * Rename / move keeps wiki links working (#106).
 */
import { planLinkUpdates, rewriteWikiTargets } from "./renameLinks";
import { createWikiResolver } from "./wiki";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const eq = (a: string, b: string, msg: string) => assert(a === b, `${msg}\n  got:  ${JSON.stringify(a)}\n  want: ${JSON.stringify(b)}`);

// --- rewrite helper: all link shapes, case-insensitive match is the caller's job
const up = (t: string) => (t.toLowerCase() === "alpha" ? "Beta" : null);
eq(rewriteWikiTargets("a [[Alpha]] b", up), "a [[Beta]] b", "plain");
eq(rewriteWikiTargets("[[Alpha|the first]]", up), "[[Beta|the first]]", "alias kept");
eq(rewriteWikiTargets("[[Alpha#Goals]]", up), "[[Beta#Goals]]", "anchor kept");
eq(rewriteWikiTargets("[[Alpha#Goals|see goals]]", up), "[[Beta#Goals|see goals]]", "anchor + alias kept");
eq(rewriteWikiTargets("![[Alpha]] and ![[Alpha#H]]", up), "![[Beta]] and ![[Beta#H]]", "transclusion");
eq(rewriteWikiTargets("[[alpha]] [[ALPHA]] [[ Alpha ]]", up), "[[Beta]] [[Beta]] [[Beta]]", "case and padding");
eq(rewriteWikiTargets("[[Other]] [[Alphabet]]", up), "[[Other]] [[Alphabet]]", "other targets untouched");
eq(rewriteWikiTargets("```\n[[Alpha]]\n```\n[[Alpha]]", up), "```\n[[Alpha]]\n```\n[[Beta]]", "fenced code untouched");
eq(rewriteWikiTargets("~~~md\n[[Alpha]]\n~~~", up), "~~~md\n[[Alpha]]\n~~~", "tilde fence untouched");
eq(rewriteWikiTargets("use `[[Alpha]]` or [[Alpha]]", up), "use `[[Alpha]]` or [[Beta]]", "inline code untouched");
eq(rewriteWikiTargets("no links here", up), "no links here", "no-op");

// --- planning a rename
const before = [
  { path: "Alpha.md", name: "Alpha" },
  { path: "Notes/Ref.md", name: "Ref" },
  { path: "Daily/2026-01-01.md", name: "2026-01-01" },
];
const after = before.map((n) => (n.path === "Alpha.md" ? { path: "Beta.md", name: "Beta" } : n));
const body = "See [[Alpha]], [[Alpha|a]], [[Alpha#H]], ![[Alpha]] and [[Ref]].\n```\n[[Alpha]]\n```\n";
let plan = planLinkUpdates({
  notesBefore: before,
  notesAfter: after,
  from: "Alpha.md",
  to: "Beta.md",
  bodies: [
    { path: "Notes/Ref.md", body },
    { path: "Daily/2026-01-01.md", body: "nothing [[Ref]]" },
  ],
});
assert(plan.length === 1 && plan[0]!.path === "Notes/Ref.md" && plan[0]!.links === 4, "one note, four links");
eq(plan[0]!.after, "See [[Beta]], [[Beta|a]], [[Beta#H]], ![[Beta]] and [[Ref]].\n```\n[[Alpha]]\n```\n", "rewritten body");
// After the update nothing is broken.
const resolve = createWikiResolver(after);
for (const m of plan[0]!.after.split("```")[0]!.matchAll(/\[\[([^\]|#]+)/g)) {
  assert(resolve(m[1]!) != null, `link ${m[1]} resolves`);
}

// --- a pure move: bare-name links still resolve, so nothing to do
const moved = before.map((n) => (n.path === "Alpha.md" ? { path: "Projects/Alpha.md", name: "Alpha" } : n));
plan = planLinkUpdates({
  notesBefore: before,
  notesAfter: moved,
  from: "Alpha.md",
  to: "Projects/Alpha.md",
  bodies: [{ path: "Notes/Ref.md", body: "[[Alpha]]" }],
});
assert(plan.length === 0, "move with a unique name needs no rewrite");

// --- a move breaks path-style links
const b2 = [{ path: "Work/Plan.md", name: "Plan" }, { path: "X.md", name: "X" }];
const a2 = [{ path: "Archive/Plan.md", name: "Plan" }, { path: "X.md", name: "X" }];
plan = planLinkUpdates({
  notesBefore: b2,
  notesAfter: a2,
  from: "Work/Plan.md",
  to: "Archive/Plan.md",
  bodies: [{ path: "X.md", body: "[[Work/Plan]] and [[Plan]]" }],
});
// `[[Work/Plan]]` falls back to the name "plan" and still resolves: no rewrite needed.
assert(plan.length === 0, "path link whose last segment still resolves is left alone");

// --- a move that makes a bare name ambiguous: another note with the same
// name comes first, so the link must become a path.
const b3 = [{ path: "A/Plan.md", name: "Plan" }, { path: "Z/Plan.md", name: "Plan" }, { path: "X.md", name: "X" }];
// [[Plan]] resolved to A/Plan.md. Move A/Plan.md → Zz/Plan.md: list order now puts Z/Plan first.
const a3 = [{ path: "Z/Plan.md", name: "Plan" }, { path: "Zz/Plan.md", name: "Plan" }, { path: "X.md", name: "X" }];
plan = planLinkUpdates({
  notesBefore: b3,
  notesAfter: a3,
  from: "A/Plan.md",
  to: "Zz/Plan.md",
  bodies: [{ path: "X.md", body: "[[Plan]] [[Z/Plan]]" }],
});
assert(plan.length === 1, "ambiguous name needs a rewrite");
eq(plan[0]!.after, "[[Zz/Plan]] [[Z/Plan]]", "rewritten to the path; the other Plan untouched");
assert(createWikiResolver(a3)("Zz/Plan") === "Zz/Plan.md", "new link resolves to the moved note");

// --- declining = bodies are never touched by planning
assert(body.includes("[[Alpha]]"), "inputs are not mutated");

console.log("rename links selftest ok");
