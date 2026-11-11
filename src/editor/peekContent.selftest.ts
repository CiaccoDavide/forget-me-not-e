/**
 * Run: npx --yes vite-node src/editor/peekContent.selftest.ts
 *
 * Wiki link peek (#107): frontmatter stripped, heading sections, a line
 * cap, and runnable / locked fences never passed through.
 */
import { peekMarkdown } from "./peekContent";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const note = [
  "---",
  "tags: [a]",
  "---",
  "",
  "# Title",
  "Intro line.",
  "",
  "## Goals",
  "- one",
  "- two",
  "",
  "## Later",
  "Other text.",
].join("\n");

let p = peekMarkdown(note, null);
assert(!p.markdown.includes("tags:") && p.markdown.startsWith("# Title"), "frontmatter stripped");
assert(!p.truncated && !p.headingMissing, "short note shown whole");

p = peekMarkdown(note, "goals");
assert(p.markdown.startsWith("## Goals") && p.markdown.includes("- two") && !p.markdown.includes("Later"), "heading section only");
p = peekMarkdown(note, "Nope");
assert(p.headingMissing && p.markdown.startsWith("# Title"), "unknown heading falls back to the note start");

// Line cap.
const long = Array.from({ length: 80 }, (_, i) => `line ${i + 1}`).join("\n");
p = peekMarkdown(long, null, 30);
assert(p.truncated && p.markdown.split("\n").length === 30 && p.markdown.endsWith("line 30"), "capped at 30 lines");
p = peekMarkdown(`${Array.from({ length: 30 }, (_, i) => `l${i}`).join("\n")}\n\n\n`, null, 30);
assert(!p.truncated, "trailing blank lines are not 'more'");

// Never cut inside a code block.
const code = ["a", "```js", ...Array.from({ length: 40 }, (_, i) => `x${i}`), "```", "after"].join("\n");
p = peekMarkdown(code, null, 10);
assert(p.markdown.includes("x39") && p.markdown.trimEnd().endsWith("```") && p.truncated, "code block kept whole");
p = peekMarkdown(["```", "open forever"].join("\n"), null, 30);
assert(p.markdown.endsWith("```"), "unterminated fence is closed");

// Runnable / locked fences are replaced, with their contents gone.
for (const kind of ["tmn-script", "tmn-three", "tmn-canvas", "tmn-lock"]) {
  const src = ["before", "```" + kind, "SECRET_PAYLOAD();", "```", "after"].join("\n");
  p = peekMarkdown(src, null);
  assert(!p.markdown.includes("SECRET_PAYLOAD"), `${kind} body removed`);
  assert(!p.markdown.includes("```" + kind), `${kind} fence removed`);
  assert(p.markdown.includes("`" + kind + "`") && p.markdown.includes("before") && p.markdown.includes("after"), `${kind} placeholder`);
}
// Harmless fences stay.
p = peekMarkdown(["```tmn-card", "Front", "---", "Back", "```", "```mermaid", "graph TD", "```"].join("\n"), null);
assert(p.markdown.includes("```tmn-card") && p.markdown.includes("```mermaid"), "other fences kept");
// A blocked fence nested in a longer outer fence is plain text of that block.
p = peekMarkdown(["````md", "```tmn-script", "x()", "```", "````"].join("\n"), null);
assert(p.markdown.includes("x()"), "example inside an outer code block is just text");

console.log("wiki peek selftest ok");
