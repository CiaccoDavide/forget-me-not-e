/** Marker prefix from `github::sync_vault` when pull-rebase hits conflicts. */

import {
  githubConflictState,
  type ConflictState,
} from "./api";

export const SYNC_CONFLICT_PREFIX = "SYNC_CONFLICT:";

export function isSyncConflictError(message: string): boolean {
  return message.includes(SYNC_CONFLICT_PREFIX);
}

export function syncConflictDetail(message: string): string {
  const idx = message.indexOf(SYNC_CONFLICT_PREFIX);
  if (idx < 0) return message.trim();
  return message.slice(idx + SYNC_CONFLICT_PREFIX.length).trim();
}

/** Build guidance from i18n strings (caller passes translated lines). */
export function formatSyncConflictGuidance(
  lines: string[],
  raw: string,
): string {
  const detail = syncConflictDetail(raw);
  const body = lines.filter(Boolean).join("\n");
  return detail ? `${body}\n\nGit said:\n${detail}`.trim() : body.trim();
}

export async function loadConflictState(): Promise<ConflictState> {
  return githubConflictState();
}

export function isMarkdownConflictPath(path: string): boolean {
  return path.replace(/\\/g, "/").toLowerCase().endsWith(".md");
}

/**
 * Merge two non-overlapping markdown sides.
 * Returns null if either side has conflict markers or line order cannot be
 * reconciled (intersection differs from a sequential union).
 */
export function tryMergeNonOverlapping(
  ours: string,
  theirs: string,
): string | null {
  if (/^<<<<<<<|^=======|^>>>>>>>/m.test(ours) || /^<<<<<<<|^=======|^>>>>>>>/m.test(theirs)) {
    return null;
  }
  const a = ours.replace(/\r\n/g, "\n");
  const b = theirs.replace(/\r\n/g, "\n");
  if (a === b) return a;

  const aLines = a.split("\n");
  const bLines = b.split("\n");

  // Identical line multisets in same order prefix/suffix style: use LCS-ish
  // simple rule — if one is a subsequence of the other, take the longer.
  if (isSubsequence(aLines, bLines)) return b;
  if (isSubsequence(bLines, aLines)) return a;

  // Disjoint line sets: concatenate with blank line if both non-empty
  const setA = new Set(aLines.filter((l) => l.trim() !== ""));
  const setB = new Set(bLines.filter((l) => l.trim() !== ""));
  let overlap = false;
  for (const line of setA) {
    if (setB.has(line)) {
      overlap = true;
      break;
    }
  }
  if (overlap) return null;

  const left = a.trimEnd();
  const right = b.trimEnd();
  if (!left) return right ? `${right}\n` : "";
  if (!right) return left ? `${left}\n` : "";
  return `${left}\n\n${right}\n`;
}

function isSubsequence(needle: string[], haystack: string[]): boolean {
  let i = 0;
  for (const line of haystack) {
    if (i < needle.length && needle[i] === line) i += 1;
  }
  return i === needle.length;
}
