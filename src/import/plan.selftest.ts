/**
 * Run: npx --yes vite-node src/import/plan.selftest.ts
 */
import {
  buildImportPlan,
  classifyNotePath,
  detectImportFlavor,
  rewriteMediaEmbeds,
  shouldSkipSourcePath,
} from "./plan";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(shouldSkipSourcePath(".obsidian/app.json"), "skip obsidian");
assert(shouldSkipSourcePath("logseq/config.edn"), "skip logseq config");
assert(!shouldSkipSourcePath("journals/2024_01_02.md"), "keep journals");

assert(
  detectImportFlavor(["journals/2024_01_02.md"]) === "logseq",
  "logseq flavor",
);
assert(
  detectImportFlavor([".obsidian/app.json", "Note.md"]) === "obsidian" ||
    detectImportFlavor(["attachments/a.png", "Note.md"]) === "obsidian",
  "obsidian flavor",
);

const logseq = classifyNotePath("journals/2024_01_02.md");
assert(logseq?.kind === "daily", "logseq daily kind");
assert(logseq?.destPath === "Daily/2024-01-02.md", "logseq dest");

const bare = classifyNotePath("2024-03-15.md");
assert(bare?.destPath === "Daily/2024-03-15.md", "bare daily");

const journal = classifyNotePath("Journal/2024-03-15.md");
assert(journal?.destPath === "Daily/2024-03-15.md", "journal daily");

const deep = classifyNotePath("Projects/foo/2024-03-15.md");
assert(deep?.kind === "note", "deep date stays note");
assert(deep?.destPath === "Projects/foo/2024-03-15.md", "deep path keep");

const week = classifyNotePath("2024-W12.md");
assert(week?.destPath === "Weekly/2024-W12.md", "weekly");

const plan = buildImportPlan({
  sourcePaths: [
    "journals/2024_01_02.md",
    "Note.md",
    "logseq/config.edn",
    "2024-W01.md",
  ],
  existingDestPaths: ["Note.md"],
  bodies: {
    "Note.md":
      "```dataview\nLIST\n```\n\n![[shot.png]]\n\n![[OtherNote]]\n",
  },
  attachmentFiles: ["attachments/shot.png"],
});

assert(plan.flavor === "logseq", "plan flavor");
assert(plan.counts.daily === 1, `daily count ${plan.counts.daily}`);
assert(plan.counts.weekly === 1, "weekly count");
assert(plan.counts.conflicts === 1, "conflict Note.md");
assert(
  plan.unknowns.some((u) => u.kind === "dataview"),
  "dataview unknown",
);
assert(
  plan.unknowns.some((u) => u.kind === "embed" && u.detail.includes("OtherNote")),
  "note embed unknown",
);
assert(
  plan.mediaCandidates.some((m) => m.suggestedName === "shot.png"),
  "media candidate",
);

const rewritten = rewriteMediaEmbeds("see ![[shot.png]] here", new Map([
  ["shot.png", "media/shot.png"],
]));
assert(rewritten.includes("![](media/shot.png)"), "rewrite embed");
assert(!rewritten.includes("![[shot.png]]"), "old embed gone");

console.log("import/plan.selftest: ok");
