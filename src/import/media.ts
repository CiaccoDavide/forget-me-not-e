/** Media path helpers for vault import. */

import type { ImportMediaCandidate } from "./plan";
import { normalizeRel } from "./plan";

const ATTACHMENT_DIRS = ["attachments", "assets", "media"];

export function attachmentDirCandidates(): string[] {
  return [...ATTACHMENT_DIRS];
}

/** Join source vault root with a relative path (POSIX-ish). */
export function joinSourcePath(sourceRoot: string, rel: string): string {
  const root = sourceRoot.replace(/[/\\]+$/, "");
  const r = normalizeRel(rel);
  const sep = sourceRoot.includes("\\") && !sourceRoot.includes("/") ? "\\" : "/";
  return `${root}${sep}${r.split("/").join(sep)}`;
}

export function uniqueSuggestedName(
  name: string,
  used: Set<string>,
): string {
  const safe = name.replace(/[^\w.\- ()[\]]+/g, "_") || "file";
  if (!used.has(safe.toLowerCase())) {
    used.add(safe.toLowerCase());
    return safe;
  }
  const dot = safe.lastIndexOf(".");
  const stem = dot > 0 ? safe.slice(0, dot) : safe;
  const ext = dot > 0 ? safe.slice(dot) : "";
  let i = 2;
  while (used.has(`${stem}-${i}${ext}`.toLowerCase())) i += 1;
  const next = `${stem}-${i}${ext}`;
  used.add(next.toLowerCase());
  return next;
}

export function dedupeMediaByBasename(
  candidates: ImportMediaCandidate[],
): ImportMediaCandidate[] {
  // Prefer attachments/ over assets/ over bare for same basename
  const rank = (rel: string) => {
    const p = normalizeRel(rel).toLowerCase();
    if (p.startsWith("attachments/")) return 0;
    if (p.startsWith("assets/")) return 1;
    if (p.startsWith("media/")) return 2;
    return 3;
  };
  const byBase = new Map<string, ImportMediaCandidate>();
  const sorted = [...candidates].sort(
    (a, b) => rank(a.sourceRel) - rank(b.sourceRel),
  );
  for (const c of sorted) {
    const base = c.suggestedName.toLowerCase();
    if (!byBase.has(base)) byBase.set(base, c);
  }
  return [...byBase.values()];
}
