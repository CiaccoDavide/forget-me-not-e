import { listMedia, localVault } from "./api";
import type { NoteEntry } from "./types";
import { parseWikiLinks, resolveWikiTarget } from "../meta/wiki";

export type VaultHealthIssue = {
  kind: "broken_wiki" | "orphan_media" | "duplicate_daily";
  detail: string;
  notePath?: string;
  /** Raw wiki target text (broken_wiki). */
  target?: string;
  /** Related paths (duplicate_daily). */
  paths?: string[];
};

export type VaultHealthReport = {
  brokenWiki: VaultHealthIssue[];
  orphanMedia: VaultHealthIssue[];
  duplicateDaily: VaultHealthIssue[];
};

const DAILY_RE = /^Daily\/(\d{4}-\d{2}-\d{2})\.md$/i;
const MEDIA_REF_RE = /media\/[^\s)"'\]]+/gi;

/** Unique broken-wiki targets in report order (first occurrence wins). */
export function uniqueBrokenWikiTargets(
  issues: VaultHealthIssue[],
): VaultHealthIssue[] {
  const seen = new Set<string>();
  const out: VaultHealthIssue[] = [];
  for (const issue of issues) {
    const key = (issue.target ?? issue.detail).trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(issue);
  }
  return out;
}

/** Scan the open vault for broken wiki targets, orphan media, duplicate dailies. */
export async function runVaultHealthCheck(
  notes?: NoteEntry[],
): Promise<VaultHealthReport> {
  const list = notes ?? (await localVault.listNotes());
  const brokenWiki: VaultHealthIssue[] = [];
  const seenDaily = new Map<string, string[]>();

  for (const note of list) {
    const daily = note.path.replace(/\\/g, "/").match(DAILY_RE);
    if (daily) {
      const day = daily[1]!;
      const arr = seenDaily.get(day) ?? [];
      arr.push(note.path);
      seenDaily.set(day, arr);
    }

    let body: string;
    try {
      body = await localVault.readNote(note.path);
    } catch {
      continue;
    }
    for (const target of parseWikiLinks(body)) {
      if (!resolveWikiTarget(target, list)) {
        brokenWiki.push({
          kind: "broken_wiki",
          detail: `[[${target}]]`,
          notePath: note.path,
          target,
        });
      }
    }
  }

  const duplicateDaily: VaultHealthIssue[] = [];
  for (const [day, paths] of seenDaily) {
    if (paths.length > 1) {
      duplicateDaily.push({
        kind: "duplicate_daily",
        detail: `${day}: ${paths.join(", ")}`,
        paths: [...paths],
      });
    }
  }

  const media = await listMedia().catch(() => []);
  const referenced = new Set<string>();
  for (const note of list) {
    try {
      const body = await localVault.readNote(note.path);
      const matches = body.match(MEDIA_REF_RE) ?? [];
      for (const m of matches) {
        referenced.add(m.replace(/\\/g, "/").replace(/^\.\//, ""));
      }
      for (const item of media) {
        if (body.includes(item.path) || body.includes(item.name)) {
          referenced.add(item.path.replace(/\\/g, "/"));
        }
      }
    } catch {
      /* skip */
    }
  }

  const orphanMedia: VaultHealthIssue[] = [];
  for (const item of media) {
    const p = item.path.replace(/\\/g, "/");
    if (!referenced.has(p) && ![...referenced].some((r) => r.endsWith(item.name))) {
      orphanMedia.push({
        kind: "orphan_media",
        detail: p,
      });
    }
  }

  return { brokenWiki, orphanMedia, duplicateDaily };
}
