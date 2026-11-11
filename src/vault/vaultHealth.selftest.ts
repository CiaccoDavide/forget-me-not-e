/**
 * Run: npx vite-node src/vault/vaultHealth.selftest.ts
 */
import {
  formatHealthReportMarkdown,
  scanVaultBodies,
  stripBrokenAnchorsInBody,
} from "./vaultHealth";
import type { MediaEntry } from "./types";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const media: MediaEntry[] = [
  { path: "media/ok.png", name: "ok.png", sizeBytes: 10 },
  { path: "media/orphan.wav", name: "orphan.wav", sizeBytes: 20 },
];

const notes = [
  {
    path: "Hub.md",
    name: "Hub.md",
    body: `# Hub\n\n[[Missing]]\n[[Target#Gone]]\n![](media/gone.png)\n- [ ] x @due(2026-13-40)\n@event(2026-01-01 10:00-09:00)\n\`\`\`tmn-card\nOnly front\n\`\`\`\n`,
    modifiedMs: Date.now(),
  },
  {
    path: "Target.md",
    name: "Target.md",
    body: `# Target\n\n## Still here\n`,
    modifiedMs: Date.now(),
  },
  {
    path: "Daily/2026-11-11.md",
    name: "2026-11-11.md",
    body: "one",
    modifiedMs: Date.now(),
  },
  {
    path: "daily/2026-11-11.md",
    name: "2026-11-11.md",
    body: "two",
    modifiedMs: Date.now(),
  },
  {
    path: "lonely.md",
    name: "lonely.md",
    body: "no links",
    modifiedMs: Date.now(),
  },
  {
    path: "Empty.md",
    name: "Empty.md",
    body: "# Empty\n",
    modifiedMs: Date.now() - 40 * 86_400_000,
  },
  {
    path: "Note.md",
    name: "Note.md",
    body: "a",
    modifiedMs: Date.now(),
  },
  {
    path: "note.md",
    name: "note.md",
    body: "b",
    modifiedMs: Date.now(),
  },
  {
    path: "BadFm.md",
    name: "BadFm.md",
    body: "---\ntags: {bad: true}\n---\n\nHi\n",
    modifiedMs: Date.now(),
  },
  {
    path: "DupCard.md",
    name: "DupCard.md",
    body: "```tmn-card\nSame\n---\n1\n```\n\n```tmn-card\nSame\n---\n2\n```\n",
    modifiedMs: Date.now(),
  },
];

// Case collision uses two different path strings that lower-case equal —
// Hub fixtures use Note.md / note.md above.

const issues = scanVaultBodies(notes, media, { nowMs: Date.now() });
const kinds = new Set(issues.map((i) => i.kind));

assert(kinds.has("broken_wiki"), "broken_wiki");
assert(kinds.has("broken_anchor"), "broken_anchor");
assert(kinds.has("missing_media"), "missing_media");
assert(kinds.has("orphan_media"), "orphan_media");
assert(kinds.has("malformed_marker"), "malformed_marker");
assert(kinds.has("bad_card"), "bad_card");
assert(kinds.has("duplicate_daily"), "duplicate_daily");
assert(kinds.has("orphan_note"), "orphan_note");
assert(kinds.has("empty_note"), "empty_note");
assert(kinds.has("case_collision"), "case_collision");
assert(kinds.has("bad_frontmatter"), "bad_frontmatter");

// Clean note should not trigger broken_wiki
const clean = scanVaultBodies(
  [
    {
      path: "A.md",
      name: "A.md",
      body: "[[B]]\n![](media/ok.png)\n",
      modifiedMs: Date.now(),
    },
    { path: "B.md", name: "B.md", body: "# B\n", modifiedMs: Date.now() },
  ],
  media,
);
assert(
  !clean.some((i) => i.kind === "broken_wiki" || i.kind === "missing_media"),
  "clean wiki/media",
);

const stripped = stripBrokenAnchorsInBody("See [[Target#Gone]] and [[Target#Still here]].", [
  { target: "Target", heading: "Gone" },
]);
assert(
  stripped === "See [[Target]] and [[Target#Still here]].",
  `strip got ${stripped}`,
);

const md = formatHealthReportMarkdown({
  issues,
  brokenWiki: issues.filter((i) => i.kind === "broken_wiki"),
  orphanMedia: issues.filter((i) => i.kind === "orphan_media"),
  duplicateDaily: issues.filter((i) => i.kind === "duplicate_daily"),
});
assert(md.includes("# Vault doctor"), "md title");
assert(md.includes("## error"), "md error");

console.log("vaultHealth.selftest: ok");
