/**
 * Run: npx vite-node src/tts/speakable.selftest.ts
 * Speakable markdown extraction for Read aloud (#86).
 */
import { toSpeakable, DEFAULT_SPEAKABLE_LABELS } from "./speakable";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function joined(md: string, opts?: Parameters<typeof toSpeakable>[1]): string {
  return toSpeakable(md, opts)
    .map((c) => c.text)
    .join(" | ");
}

function assertNoEmpty(chunks: ReturnType<typeof toSpeakable>) {
  for (const c of chunks) {
    assert(c.text.trim().length > 0, `empty chunk at ${c.from}-${c.to}`);
    assert(c.from <= c.to, `bad range ${c.from}-${c.to}`);
  }
}

// Frontmatter dropped; lang from frontmatter.
{
  const md = `---\nlang: it\ntags: [a]\n---\nCiao mondo.\n`;
  const chunks = toSpeakable(md);
  assertNoEmpty(chunks);
  assert(!joined(md).includes("tags"), joined(md));
  assert(joined(md).includes("Ciao mondo"), joined(md));
  assert(chunks[0]?.lang === "it", `lang=${chunks[0]?.lang}`);
  assert(chunks[0]!.from >= md.indexOf("Ciao"), "offset past frontmatter");
}

// Headings + paragraphs pause.
{
  const md = `# Title\n\nFirst sentence. Second one!\n`;
  const chunks = toSpeakable(md);
  assertNoEmpty(chunks);
  assert(chunks[0]!.text === "Title", chunks[0]!.text);
  assert(chunks[0]!.pauseAfterMs >= 400, "heading pause");
  assert(joined(md).includes("First sentence"), joined(md));
}

// Nested lists + tasks.
{
  const md = `- [ ] Buy milk\n- [x] Done thing\n  - nested\n`;
  const j = joined(md);
  assert(j.includes(`${DEFAULT_SPEAKABLE_LABELS.todo}: Buy milk`), j);
  assert(j.includes(`${DEFAULT_SPEAKABLE_LABELS.done}: Done thing`), j);
  assert(j.includes("nested"), j);
}

// Links (text only) + wiki + alias + image alt.
{
  const md =
    `See [docs](https://example.com/path) and [[Note|alias]] and [[Bare]].\n` +
    `![cat photo](cat.png) and ![](no-alt.png)\n`;
  const j = joined(md);
  assert(j.includes("docs"), j);
  assert(!j.includes("example.com"), j);
  assert(j.includes("alias"), j);
  assert(j.includes("Bare"), j);
  assert(!j.includes("[["), j);
  assert(j.includes("cat photo"), j);
  assert(j.includes(DEFAULT_SPEAKABLE_LABELS.image), j);
}

// Code / math fences skipped unless readCode.
{
  const md =
    `Before.\n\n\`\`\`js\nconsole.log(1)\n\`\`\`\n\n` +
    `$$x = 1$$\n\nAfter $y$ end.\n`;
  const j = joined(md);
  assert(j.includes(DEFAULT_SPEAKABLE_LABELS.codeSkipped), j);
  assert(!j.includes("console.log"), j);
  assert(j.includes(DEFAULT_SPEAKABLE_LABELS.mathSkipped), j);
  assert(j.includes("Before") && j.includes("After"), j);
  const withCode = joined(md, { readCode: true });
  assert(withCode.includes("console.log"), withCode);
}

// Tables.
{
  const md = `| Name | Age |\n| --- | --- |\n| Ada | 36 |\n`;
  const j = joined(md);
  assert(j.includes("Name: Ada"), j);
  assert(j.includes("Age: thirty-six"), j);
}

// Footnotes definitions dropped; reference may remain as text.
{
  const md = `Hello[^1].\n\n[^1]: secret footnote\n`;
  const j = joined(md);
  assert(j.includes("Hello"), j);
  assert(!j.includes("secret footnote"), j);
}

// HTML comments dropped.
{
  const md = `Visible <!-- hidden --> still.\n`;
  const j = joined(md);
  assert(j.includes("Visible"), j);
  assert(j.includes("still"), j);
  assert(!j.includes("hidden"), j);
}

// from/to selection slice.
{
  const md = `Alpha sentence. Beta sentence. Gamma sentence.\n`;
  const betaAt = md.indexOf("Beta");
  const chunks = toSpeakable(md, {
    from: betaAt,
    to: md.indexOf("Gamma"),
  });
  assertNoEmpty(chunks);
  const j = chunks.map((c) => c.text).join(" ");
  assert(j.includes("Beta"), j);
  assert(!j.includes("Gamma"), j);
  assert(!j.includes("Alpha"), j);
}

// CJK sentence splitting via Segmenter when available.
{
  const md = `こんにちは。元気ですか。\n`;
  const chunks = toSpeakable(md, { lang: "ja" });
  assertNoEmpty(chunks);
  assert(chunks.length >= 1, `got ${chunks.length}`);
  assert(joined(md, { lang: "ja" }).includes("こんにちは"), joined(md));
}

// Arabic.
{
  const md = `مرحبا بالعالم. كيف حالك؟\n`;
  const chunks = toSpeakable(md, { lang: "ar" });
  assertNoEmpty(chunks);
  assert(joined(md, { lang: "ar" }).includes("مرحبا"), joined(md));
}

// Deterministic + no empty.
{
  const md = `# A\n\n- [ ] x\n\n\`\`\`\ncode\n\`\`\`\n`;
  const a = JSON.stringify(toSpeakable(md));
  const b = JSON.stringify(toSpeakable(md));
  assert(a === b, "not deterministic");
  assertNoEmpty(toSpeakable(md));
}

// Ranges point into source.
{
  const md = `Hello **world** today.\n`;
  for (const c of toSpeakable(md)) {
    assert(md.slice(c.from, c.to).length >= 0, "slice ok");
    assert(c.from >= 0 && c.to <= md.length, `oob ${c.from}-${c.to}`);
  }
}

// Read aloud must not drop words or symbols (numbers, %, currency, "<" in prose).
{
  const j = joined("Costs $5 and $10, up 50% in 2026 & more.\n");
  assert(!j.includes(DEFAULT_SPEAKABLE_LABELS.mathSkipped), j);
  assert(j.includes("five dollars") && j.includes("ten dollars"), j);
  assert(j.includes("fifty percent") && j.includes("twenty twenty-six"), j);
  assert(j.includes(" and more"), j);
  const lt = joined("If a < b and c > d then stop.\n");
  assert(lt.includes("less than") || lt.includes("b and c"), lt);
  assert(lt.includes("then stop"), lt);
  const real = joined("Real $x$ math here.\n");
  assert(real.includes(DEFAULT_SPEAKABLE_LABELS.mathSkipped), real);
}

// A selection that starts with indentation is not an indented code block.
{
  const md = "Intro.\n\n        indented words here\n";
  const from = md.indexOf("        ");
  const chunks = toSpeakable(md, { from, to: md.length });
  const j = chunks.map((c) => c.text).join(" ");
  assert(j.includes("indented words here"), j);
  assert(!j.includes(DEFAULT_SPEAKABLE_LABELS.codeSkipped), j);
  assert(chunks[0]!.from >= md.indexOf("indented"), "offset skips leading spaces");
}

console.log("speakable.selftest: ok");
