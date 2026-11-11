/**
 * Daily note rollover (#114): carry unfinished tasks into today's Daily note.
 */
import { dailyNotePath } from "../calendar/dailyNote";
import { addDays, dayKey, parseDayKey } from "../calendar/dates";
import {
  parseDeferDate,
  parseDueIso,
  parseRecurrence,
  parseTasks,
  parseWaitingFor,
  TASK_LINE_RE,
} from "./parse";

export type RolloverMode = "off" | "ask" | "always";
export type RolloverStyle = "move" | "copy";

export const CARRIED_OVER_HEADING = "## Carried over";

export type RolloverSourceDoc = {
  dayKey: string;
  path: string;
  markdown: string;
};

export type RolloverCandidate = {
  /** Stable id: `${sourceDay}:${rootLineIndex}` */
  id: string;
  sourceDay: string;
  sourcePath: string;
  /** Root + nested open-task line indexes in the source note. */
  lineIndices: number[];
  /** Full source lines (open tasks) to carry. */
  lines: string[];
  label: string;
};

export type RolloverPrefs = {
  mode: RolloverMode;
  lookbackDays: number;
  style: RolloverStyle;
};

export function normalizeRolloverMode(
  value: string | null | undefined,
): RolloverMode {
  const v = value?.trim().toLowerCase();
  if (v === "ask" || v === "always") return v;
  return "off";
}

export function normalizeRolloverStyle(
  value: string | null | undefined,
): RolloverStyle {
  return value?.trim().toLowerCase() === "copy" ? "copy" : "move";
}

export function normalizeLookbackDays(value: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 7;
  return Math.min(30, Math.max(1, Math.round(value)));
}

export function previousDailyKeys(
  todayKey: string,
  lookbackDays: number,
): string[] {
  const start = parseDayKey(todayKey);
  const n = normalizeLookbackDays(lookbackDays);
  const keys: string[] = [];
  for (let i = 1; i <= n; i += 1) {
    keys.push(dayKey(addDays(start, -i)));
  }
  return keys;
}

export function previousDailyPaths(
  todayKey: string,
  lookbackDays: number,
): string[] {
  return previousDailyKeys(todayKey, lookbackDays).map(dailyNotePath);
}

function taskIndent(line: string): number {
  const m = line.match(/^(\s*)/);
  return m?.[1]?.length ?? 0;
}

/** Fingerprint for duplicate detection (body without list/checkbox chrome). */
export function taskFingerprint(line: string): string {
  const m = line.match(TASK_LINE_RE);
  let body = (m?.[4] ?? line).trim().toLowerCase();
  body = body.replace(/\s*→\s*\[\[[^\]]+\]\]\s*$/u, "").trim();
  const struck = body.match(/^~~([\s\S]*)~~$/);
  if (struck) body = struck[1]!.trim();
  return body.replace(/\s+/g, " ").trim();
}

/** Source line already rewritten by a previous move. */
export function isRolledSourceLine(line: string): boolean {
  const m = line.match(TASK_LINE_RE);
  if (!m) return false;
  const body = m[4] ?? "";
  return (
    m[2].toLowerCase() === "x" &&
    /~~.+~~/.test(body) &&
    /→\s*\[\[[^\]]+\]\]/.test(body)
  );
}

function isEligibleOpenTask(
  text: string,
  todayKey: string,
  now: Date,
): boolean {
  if (parseRecurrence(text)) return false;
  if (parseWaitingFor(text)) return false;
  const defer = parseDeferDate(text);
  if (defer && defer.getTime() > now.getTime()) return false;
  const dueIso = parseDueIso(text);
  if (dueIso) {
    const dueDay = dueIso.slice(0, 10);
    if (dueDay > todayKey) return false;
  }
  return true;
}

/**
 * Collect open-task blocks from previous daily notes.
 * Nested open tasks travel with the nearest less-indented open parent.
 */
export function collectRolloverCandidates(
  sources: RolloverSourceDoc[],
  opts: { todayKey: string; now?: Date },
): RolloverCandidate[] {
  const now = opts.now ?? new Date();
  const out: RolloverCandidate[] = [];

  for (const src of sources) {
    const tasks = parseTasks(src.markdown, src.path).filter((t) => !t.checked);
    if (!tasks.length) continue;

    type Block = {
      lineIndices: number[];
      lines: string[];
      rootIndent: number;
      label: string;
    };
    const blocks: Block[] = [];

    for (const task of tasks) {
      if (isRolledSourceLine(task.line)) continue;
      if (!isEligibleOpenTask(task.text, opts.todayKey, now)) continue;
      const indent = taskIndent(task.line);
      const parent = blocks[blocks.length - 1];
      if (parent && indent > parent.rootIndent) {
        parent.lineIndices.push(task.lineIndex);
        parent.lines.push(task.line);
        continue;
      }
      blocks.push({
        lineIndices: [task.lineIndex],
        lines: [task.line],
        rootIndent: indent,
        label: task.label || task.text.trim() || task.line.trim(),
      });
    }

    for (const block of blocks) {
      const root = block.lineIndices[0]!;
      out.push({
        id: `${src.dayKey}:${root}`,
        sourceDay: src.dayKey,
        sourcePath: src.path,
        lineIndices: block.lineIndices,
        lines: block.lines,
        label: block.label,
      });
    }
  }

  return out;
}

function existingFingerprints(markdown: string): Set<string> {
  const set = new Set<string>();
  for (const task of parseTasks(markdown)) {
    set.add(taskFingerprint(task.line));
  }
  return set;
}

/** Ensure carried lines stay open checkboxes. */
export function asOpenTaskLine(line: string): string {
  const m = line.match(TASK_LINE_RE);
  if (!m) return line;
  return `${m[1]}[ ]${m[3]}${m[4] ?? ""}`;
}

/**
 * Move marker: checked + strikethrough body + wiki link to today's Daily note.
 */
export function movedSourceLine(line: string, todayKey: string): string {
  const m = line.match(TASK_LINE_RE);
  if (!m) return line;
  let body = (m[4] ?? "").trim();
  if (!/^~~[\s\S]*~~$/.test(body)) {
    body = `~~${body}~~`;
  }
  const link = `[[Daily/${todayKey}]]`;
  if (!body.includes(link)) {
    body = `${body} → ${link}`;
  }
  return `${m[1]}[x]${m[3]}${body}`;
}

function appendCarriedSection(
  todayMarkdown: string,
  carryLines: string[],
): string {
  if (!carryLines.length) return todayMarkdown;
  const block = carryLines.join("\n");
  const headingRe = /^## Carried over\s*$/m;
  if (headingRe.test(todayMarkdown)) {
    // Insert after heading (and any existing carried lines) before the next ## heading.
    const lines = todayMarkdown.split("\n");
    let headingAt = -1;
    for (let i = 0; i < lines.length; i += 1) {
      if (/^## Carried over\s*$/.test(lines[i]!)) {
        headingAt = i;
        break;
      }
    }
    if (headingAt < 0) {
      const base = todayMarkdown.trimEnd();
      return `${base}\n\n${CARRIED_OVER_HEADING}\n\n${block}\n`;
    }
    let insertAt = headingAt + 1;
    while (insertAt < lines.length && !/^##\s/.test(lines[insertAt]!)) {
      insertAt += 1;
    }
    // Skip a blank line right after the heading when appending at end of section.
    const prefix = lines.slice(0, insertAt);
    const suffix = lines.slice(insertAt);
    const needsBlankBefore =
      prefix.length && prefix[prefix.length - 1]!.trim() !== "";
    const chunk = [
      ...(needsBlankBefore ? [""] : []),
      ...carryLines,
      ...(suffix.length && suffix[0]!.trim() !== "" ? [""] : []),
    ];
    return [...prefix, ...chunk, ...suffix].join("\n");
  }
  const base = todayMarkdown.trimEnd();
  return base
    ? `${base}\n\n${CARRIED_OVER_HEADING}\n\n${block}\n`
    : `${CARRIED_OVER_HEADING}\n\n${block}\n`;
}

export type ApplyRolloverResult = {
  todayMarkdown: string;
  /** Source notes that changed (move mode). */
  sourceUpdates: { path: string; markdown: string }[];
  carriedCount: number;
};

/**
 * Apply selected candidates: append to today; optionally rewrite sources.
 * Skips fingerprints already present in today's note (idempotent).
 */
export function applyRollover(
  todayMarkdown: string,
  sources: RolloverSourceDoc[],
  selected: RolloverCandidate[],
  opts: { todayKey: string; style: RolloverStyle },
): ApplyRolloverResult {
  const seen = existingFingerprints(todayMarkdown);
  const byPath = new Map(sources.map((s) => [s.path, s.markdown] as const));
  const carryLines: string[] = [];
  const touched = new Set<string>();

  for (const cand of selected) {
    const openLines = cand.lines.map(asOpenTaskLine);
    const fresh = openLines.filter((line) => {
      const fp = taskFingerprint(line);
      if (!fp || seen.has(fp)) return false;
      seen.add(fp);
      return true;
    });
    if (!fresh.length) continue;
    carryLines.push(...fresh);

    if (opts.style === "move") {
      const md = byPath.get(cand.sourcePath);
      if (md == null) continue;
      const lines = md.split("\n");
      for (const idx of cand.lineIndices) {
        const line = lines[idx];
        if (line == null || isRolledSourceLine(line)) continue;
        lines[idx] = movedSourceLine(line, opts.todayKey);
      }
      byPath.set(cand.sourcePath, lines.join("\n"));
      touched.add(cand.sourcePath);
    }
  }

  const nextToday = appendCarriedSection(todayMarkdown, carryLines);
  const sourceUpdates =
    opts.style === "move"
      ? [...touched].map((path) => ({
          path,
          markdown: byPath.get(path)!,
        }))
      : [];

  return {
    todayMarkdown: nextToday,
    sourceUpdates,
    carriedCount: carryLines.length,
  };
}
