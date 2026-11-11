/** Wiki link peek (#107): what a hover preview of a note may show. Pure. */
import { parseFrontmatter } from "../meta/frontmatter";
import { sliceMarkdownByHeading } from "../meta/transclusion";

export const PEEK_MAX_LINES = 30;

/** Fences that run code, hold a board, or hide a secret: never live in a peek. */
const BLOCKED_FENCES = new Set(["tmn-script", "tmn-three", "tmn-canvas", "tmn-lock"]);
const FENCE_OPEN_RE = /^(\s*)(`{3,}|~{3,})\s*([\w-]*)/;

export type PeekContent = {
  markdown: string;
  /** More of the note exists below what is shown. */
  truncated: boolean;
  /** The link named a heading that the note does not have. */
  headingMissing: boolean;
};

export function peekMarkdown(
  raw: string,
  heading: string | null,
  maxLines = PEEK_MAX_LINES,
): PeekContent {
  const { body } = parseFrontmatter(raw);
  let text = body;
  let headingMissing = false;
  if (heading?.trim()) {
    const section = sliceMarkdownByHeading(body, heading);
    if (section == null) headingMissing = true;
    else text = section;
  }

  const out: string[] = [];
  let fence: { marker: string; blocked: boolean } | null = null;
  let truncated = false;
  for (const line of text.replace(/^\n+/, "").split("\n")) {
    const m = FENCE_OPEN_RE.exec(line);
    if (fence) {
      const closes = m && m[2]![0] === fence.marker[0] && m[2]!.length >= fence.marker.length && !m[3];
      if (!fence.blocked) out.push(line);
      if (closes) fence = null;
    } else if (m) {
      const blocked = BLOCKED_FENCES.has(m[3]!.toLowerCase());
      fence = { marker: m[2]!, blocked };
      out.push(blocked ? `> \`${m[3]}\`` : line);
    } else {
      out.push(line);
    }
    // Stop at the limit, but never in the middle of a visible code block.
    if (out.length >= maxLines && !fence) {
      truncated = true;
      break;
    }
  }
  if (fence && !fence.blocked) out.push(fence.marker);
  // "Truncated" only if something non-empty was left out.
  if (truncated) {
    const shown = out.length;
    const all = text.replace(/^\n+/, "").split("\n");
    truncated = all.slice(shown).some((l) => l.trim().length > 0);
  }
  return { markdown: out.join("\n").trimEnd(), truncated, headingMissing };
}
