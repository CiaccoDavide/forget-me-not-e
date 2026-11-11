/**
 * Vault doctor (#8, #119): scan the open vault for quiet rot.
 */
import { readSrs, writeSrs } from "../cards/api";
import { readTaskBoard } from "../board/api";
import { cloudStatus } from "../sync/cloud";
import { readTextFile } from "../app/config";
import { listFilesUnder, listMedia, localVault } from "./api";
import type { MediaEntry, NoteEntry } from "./types";
import { historyKeyForPath, scanVaultBodies } from "./vaultHealthChecks";
import type {
  VaultHealthIssue,
  VaultHealthReport,
  VaultHealthSeverity,
} from "./vaultHealthTypes";

export type {
  VaultHealthIssue,
  VaultHealthKind,
  VaultHealthReport,
  VaultHealthSeverity,
} from "./vaultHealthTypes";

export {
  scanVaultBodies,
  stripBrokenAnchorsInBody,
  checkBrokenWikiAndAnchors,
  checkMissingMedia,
  checkMalformedMarkers,
  checkCards,
  checkFrontmatter,
  checkEmptyNote,
} from "./vaultHealthChecks";

export function uniqueBrokenWikiTargets(
  issues: VaultHealthIssue[],
): VaultHealthIssue[] {
  const seen = new Set<string>();
  const out: VaultHealthIssue[] = [];
  for (const issue of issues) {
    if (issue.kind !== "broken_wiki") continue;
    const key = (issue.target ?? issue.detail).trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(issue);
  }
  return out;
}

export function groupIssuesBySeverity(
  issues: VaultHealthIssue[],
): Record<VaultHealthSeverity, VaultHealthIssue[]> {
  const out: Record<VaultHealthSeverity, VaultHealthIssue[]> = {
    error: [],
    warning: [],
    info: [],
  };
  for (const issue of issues) out[issue.severity].push(issue);
  return out;
}

export function countIssues(report: VaultHealthReport): {
  total: number;
  errors: number;
  warnings: number;
  infos: number;
} {
  const grouped = groupIssuesBySeverity(report.issues);
  return {
    total: report.issues.length,
    errors: grouped.error.length,
    warnings: grouped.warning.length,
    infos: grouped.info.length,
  };
}

export function formatHealthReportMarkdown(report: VaultHealthReport): string {
  const counts = countIssues(report);
  const lines = [
    `# Vault doctor`,
    "",
    `${counts.total} issue(s): ${counts.errors} error(s), ${counts.warnings} warning(s), ${counts.infos} info.`,
    "",
  ];
  const order: VaultHealthSeverity[] = ["error", "warning", "info"];
  const grouped = groupIssuesBySeverity(report.issues);
  for (const sev of order) {
    const list = grouped[sev];
    if (list.length === 0) continue;
    lines.push(`## ${sev}`, "");
    for (const issue of list) {
      const loc = [
        issue.notePath,
        issue.line != null ? `L${issue.line + 1}` : null,
      ]
        .filter(Boolean)
        .join(":");
      lines.push(
        `- **${issue.kind}**${loc ? ` (${loc})` : ""}: ${issue.detail}`,
      );
    }
    lines.push("");
  }
  return `${lines.join("\n").trim()}\n`;
}

function sliceReport(issues: VaultHealthIssue[]): VaultHealthReport {
  return {
    issues,
    brokenWiki: issues.filter((i) => i.kind === "broken_wiki"),
    orphanMedia: issues.filter((i) => i.kind === "orphan_media"),
    duplicateDaily: issues.filter((i) => i.kind === "duplicate_daily"),
  };
}

async function loadBodies(
  list: NoteEntry[],
): Promise<Array<NoteEntry & { body: string }>> {
  const paths = list.map((n) => n.path);
  const out: Array<NoteEntry & { body: string }> = [];
  if (localVault.readNotes && paths.length > 0) {
    const chunkSize = 80;
    for (let i = 0; i < paths.length; i += chunkSize) {
      const chunk = paths.slice(i, i + chunkSize);
      const bodies = await localVault.readNotes(chunk);
      for (let j = 0; j < chunk.length; j++) {
        const body = bodies[j];
        if (body == null) continue;
        out.push({ ...list[i + j]!, body });
      }
      await new Promise((r) => setTimeout(r, 0));
    }
    return out;
  }
  for (const note of list) {
    try {
      out.push({ ...note, body: await localVault.readNote(note.path) });
    } catch {
      /* skip */
    }
  }
  return out;
}

async function scanStaleMeta(
  notes: NoteEntry[],
  vaultPath: string | null,
): Promise<VaultHealthIssue[]> {
  const out: VaultHealthIssue[] = [];
  const noteSet = new Set(
    notes.map((n) => n.path.replace(/\\/g, "/").toLowerCase()),
  );

  try {
    const srs = await readSrs();
    for (const [id, card] of Object.entries(srs.cards)) {
      const note = card.note?.replace(/\\/g, "/");
      if (note && !noteSet.has(note.toLowerCase())) {
        out.push({
          kind: "stale_meta",
          severity: "warning",
          detail: `SRS card ${id.slice(0, 12)}… → missing note`,
          notePath: note,
          metaPath: `.forgetmenote/srs.json#${id}`,
        });
      }
    }
  } catch {
    /* ignore */
  }

  try {
    const board = await readTaskBoard();
    for (const card of board.cards) {
      const note = card.notePath?.replace(/\\/g, "/");
      if (note && !noteSet.has(note.toLowerCase())) {
        out.push({
          kind: "stale_meta",
          severity: "warning",
          detail: `Board card “${card.title}” → missing ${note}`,
          notePath: note,
          metaPath: `.forgetmenote/boards/${board.id}.json`,
        });
      }
    }
  } catch {
    /* ignore */
  }

  if (!vaultPath) return out;

  try {
    const memFiles = await listFilesUnder(
      vaultPath,
      ".forgetmenote/assist-memory",
    );
    for (const rel of memFiles) {
      const path = rel.replace(/\\/g, "/");
      if (!path.toLowerCase().endsWith(".md")) continue;
      try {
        const abs = `${vaultPath.replace(/\/$/, "")}/${path}`;
        const text = await readTextFile(abs);
        const m = text.match(/<!--\s*note:\s*([^\s>]+)\s*-->/);
        const notePath = m?.[1]?.replace(/\\/g, "/");
        if (notePath && !noteSet.has(notePath.toLowerCase())) {
          out.push({
            kind: "stale_meta",
            severity: "info",
            detail: `Assist memory for missing ${notePath}`,
            notePath,
            metaPath: path.startsWith(".forgetmenote/")
              ? path
              : `.forgetmenote/assist-memory/${path.split("/").pop()}`,
          });
        }
      } catch {
        /* skip */
      }
    }
  } catch {
    /* no dir */
  }

  try {
    const histFiles = await listFilesUnder(vaultPath, ".forgetmenote/history");
    const liveKeys = new Set<string>();
    for (const n of notes) {
      liveKeys.add(await historyKeyForPath(n.path.replace(/\\/g, "/")));
    }
    const folders = new Set<string>();
    for (const rel of histFiles) {
      const parts = rel.replace(/\\/g, "/").split("/");
      const idx = parts.indexOf("history");
      const folder = idx >= 0 ? parts[idx + 1] : parts[0];
      if (folder) folders.add(folder);
    }
    for (const folder of folders) {
      if (liveKeys.has(folder)) continue;
      out.push({
        kind: "stale_meta",
        severity: "info",
        detail: `History folder ${folder} has no matching note`,
        metaPath: `.forgetmenote/history/${folder}`,
      });
    }
  } catch {
    /* no history */
  }

  return out;
}

/** Scan the open vault for all Vault doctor kinds (#119). */
export async function runVaultHealthCheck(
  notes?: NoteEntry[],
  opts?: { vaultPath?: string | null },
): Promise<VaultHealthReport> {
  const list = notes ?? (await localVault.listNotes());
  const media = await listMedia().catch(() => [] as MediaEntry[]);
  const withBodies = await loadBodies(list);
  const issues = scanVaultBodies(withBodies, media);
  issues.push(...(await scanStaleMeta(list, opts?.vaultPath ?? null)));

  try {
    const cloud = await cloudStatus();
    for (const c of cloud.conflicts) {
      issues.push({
        kind: "cloud_conflict",
        severity: "warning",
        detail: `${c.copy} ↔ ${c.original}${c.originalExists ? "" : " (original missing)"}`,
        paths: [c.copy, c.original],
      });
    }
  } catch {
    /* not a cloud folder */
  }

  return sliceReport(issues);
}

/** Remove SRS rows whose note path is gone. */
export async function pruneStaleSrsEntries(
  notePaths: Iterable<string>,
): Promise<number> {
  const noteSet = new Set(
    [...notePaths].map((p) => p.replace(/\\/g, "/").toLowerCase()),
  );
  const srs = await readSrs();
  let removed = 0;
  const nextCards = { ...srs.cards };
  for (const [id, card] of Object.entries(srs.cards)) {
    const note = card.note?.replace(/\\/g, "/");
    if (note && !noteSet.has(note.toLowerCase())) {
      delete nextCards[id];
      removed += 1;
    }
  }
  if (removed > 0) await writeSrs({ ...srs, cards: nextCards });
  return removed;
}
