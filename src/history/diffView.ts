/** Note history diff (#113): fold unchanged runs and summarise changes. Pure. */
import { lineDiff, type DiffLine } from "../assist/lineDiff";

export type DiffRow =
  | { kind: "line"; type: DiffLine["type"]; text: string }
  /** `count` unchanged lines hidden here. */
  | { kind: "gap"; count: number };

export type DiffSummary = { added: number; removed: number; identical: boolean };

/** Keep `context` unchanged lines around each change; fold the rest. */
export function collapseDiff(lines: readonly DiffLine[], context = 3): DiffRow[] {
  const keep = new Uint8Array(lines.length);
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i]!.type === "equal") continue;
    for (let j = Math.max(0, i - context); j <= Math.min(lines.length - 1, i + context); j += 1) keep[j] = 1;
  }
  const rows: DiffRow[] = [];
  let hidden = 0;
  for (let i = 0; i < lines.length; i += 1) {
    if (keep[i]) {
      if (hidden > 0) {
        rows.push({ kind: "gap", count: hidden });
        hidden = 0;
      }
      rows.push({ kind: "line", type: lines[i]!.type, text: lines[i]!.text });
    } else {
      hidden += 1;
    }
  }
  if (hidden > 0) rows.push({ kind: "gap", count: hidden });
  return rows;
}

export function summarizeDiff(lines: readonly DiffLine[]): DiffSummary {
  let added = 0;
  let removed = 0;
  for (const l of lines) {
    if (l.type === "add") added += 1;
    else if (l.type === "del") removed += 1;
  }
  return { added, removed, identical: added === 0 && removed === 0 };
}

/**
 * Diff from an older text to a newer one, folded for display. "del" lines
 * exist only in `older`, "add" lines only in `newer`.
 */
export function historyDiff(older: string, newer: string, context = 3) {
  const { lines, truncated } = lineDiff(older, newer);
  return {
    rows: collapseDiff(lines, context),
    summary: summarizeDiff(lines),
    truncated,
    /** Text present in `older` but gone from `newer` — what a restore would bring back. */
    onlyInOlder: lines
      .filter((l) => l.type === "del")
      .map((l) => l.text)
      .join("\n"),
  };
}
