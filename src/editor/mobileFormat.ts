/**
 * Phone format-bar helpers (#140) — pure line edits for heading cycle / checkbox.
 */

export type LineEditResult = {
  text: string;
  /** Absolute selection after edit. */
  selection: { from: number; to: number };
};

function lineBounds(text: string, lineIndex: number): {
  start: number;
  end: number;
  line: string;
} | null {
  const lines = text.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return null;
  let start = 0;
  for (let i = 0; i < lineIndex; i++) start += lines[i]!.length + 1;
  const line = lines[lineIndex]!;
  return { start, end: start + line.length, line };
}

const HEADING_RE = /^(#{1,6})\s+(.*)$/;

/** Cycle: plain → # → ## → … → ###### → plain (keeps body text). */
export function cycleHeadingAtLine(
  text: string,
  lineIndex: number,
): LineEditResult {
  const bounds = lineBounds(text, lineIndex);
  if (!bounds) {
    return { text, selection: { from: 0, to: 0 } };
  }
  const { start, end, line } = bounds;
  const m = line.match(HEADING_RE);
  let nextLine: string;
  if (!m) {
    const body = line.replace(/^\s+/, "");
    nextLine = `# ${body}`;
  } else {
    const level = m[1]!.length;
    const body = m[2] ?? "";
    if (level >= 6) nextLine = body;
    else nextLine = `${"#".repeat(level + 1)} ${body}`;
  }
  const next = text.slice(0, start) + nextLine + text.slice(end);
  return {
    text: next,
    selection: { from: start, to: start + nextLine.length },
  };
}

const TASK_PREFIX_RE = /^(\s*)([-*+]|\d+\.)\s+\[([ xX])\]\s+(.*)$/;
const LIST_PREFIX_RE = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;

/** Make the line a GFM open checkbox (or leave an existing task line). */
export function ensureCheckboxAtLine(
  text: string,
  lineIndex: number,
): LineEditResult {
  const bounds = lineBounds(text, lineIndex);
  if (!bounds) {
    return { text, selection: { from: 0, to: 0 } };
  }
  const { start, end, line } = bounds;
  if (TASK_PREFIX_RE.test(line)) {
    return { text, selection: { from: start, to: end } };
  }
  let nextLine: string;
  const list = line.match(LIST_PREFIX_RE);
  if (list) {
    nextLine = `${list[1]}${list[2]} [ ] ${list[3]}`;
  } else {
    const body = line.replace(/^\s+/, "");
    nextLine = body ? `- [ ] ${body}` : "- [ ] ";
  }
  const next = text.slice(0, start) + nextLine + text.slice(end);
  const caret = start + nextLine.length;
  return {
    text: next,
    selection: { from: caret, to: caret },
  };
}

/** Wrap selection (or insert) with backtick code markers. */
export function wrapInlineCode(
  text: string,
  from: number,
  to: number,
): LineEditResult {
  const selected = text.slice(from, to);
  if (selected.length > 0) {
    const insert = `\`${selected}\``;
    const next = text.slice(0, from) + insert + text.slice(to);
    return {
      text: next,
      selection: { from: from + 1, to: from + 1 + selected.length },
    };
  }
  const insert = "``";
  const next = text.slice(0, from) + insert + text.slice(to);
  return {
    text: next,
    selection: { from: from + 1, to: from + 1 },
  };
}
