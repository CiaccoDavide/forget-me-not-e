/** Helpers for filing text out of the Inbox note. */

export function inboxWikiStem(inboxPath: string): string {
  const base = inboxPath.replace(/\\/g, "/").split("/").pop() ?? "Inbox.md";
  return base.replace(/\.md$/i, "") || "Inbox";
}

/** Body under caret's ## section, or selection, or body after first H1. */
export function extractInboxChunk(
  content: string,
  opts: { selection?: string | null; cursorOffset?: number | null },
): { chunk: string; nextContent: string } | null {
  const selection = opts.selection?.trim();
  if (selection) {
    const idx = content.indexOf(selection);
    if (idx < 0) {
      // Selection may normalize newlines — try loose remove once
      return null;
    }
    const nextContent =
      content.slice(0, idx) + content.slice(idx + selection.length);
    return { chunk: selection, nextContent: tidyGaps(nextContent) };
  }

  const cursor = opts.cursorOffset ?? 0;
  const section = sectionAt(content, cursor);
  if (section) {
    const nextContent =
      content.slice(0, section.start) + content.slice(section.end);
    return {
      chunk: content.slice(section.start, section.end).trim(),
      nextContent: tidyGaps(nextContent),
    };
  }

  const afterH1 = bodyAfterFirstH1(content);
  if (!afterH1.chunk.trim()) return null;
  return {
    chunk: afterH1.chunk.trim(),
    nextContent: tidyGaps(afterH1.kept),
  };
}

function tidyGaps(s: string): string {
  return s.replace(/\n{3,}/g, "\n\n").replace(/^\n+/, "").trimEnd() + (s.trim() ? "\n" : "");
}

function sectionAt(
  content: string,
  cursor: number,
): { start: number; end: number } | null {
  const re = /^##\s+.+$/gm;
  const starts: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) {
    starts.push(m.index);
  }
  if (starts.length === 0) return null;
  let start = starts[0]!;
  for (const s of starts) {
    if (s <= cursor) start = s;
    else break;
  }
  const nextIdx = starts.find((s) => s > start);
  const end = nextIdx ?? content.length;
  return { start, end };
}

function bodyAfterFirstH1(content: string): { kept: string; chunk: string } {
  const m = content.match(/^#\s+.+$/m);
  if (!m || m.index == null) {
    return { kept: "", chunk: content };
  }
  const after = m.index + m[0].length;
  return {
    kept: content.slice(0, after).trimEnd() + "\n",
    chunk: content.slice(after),
  };
}

export function appendFiledBlock(
  targetBody: string,
  chunk: string,
  backlink: string | null,
): string {
  const block = backlink
    ? `${chunk.trim()}\n\n${backlink}\n`
    : `${chunk.trim()}\n`;
  if (!targetBody.trim()) return block.endsWith("\n") ? block : `${block}\n`;
  const base = targetBody.endsWith("\n") ? targetBody : `${targetBody}\n`;
  return `${base}\n${block}`;
}
