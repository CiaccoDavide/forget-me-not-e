/** Execute a dry-run ImportPlan into the open vault (source never written). */

import {
  importMediaPath,
  listFilesUnder,
  listNotesAt,
  localVault,
  readNoteAt,
} from "../vault/api";
import {
  attachmentDirCandidates,
  dedupeMediaByBasename,
  joinSourcePath,
} from "./media";
import {
  buildImportPlan,
  normalizeRel,
  rewriteMediaEmbeds,
  type ImportPlan,
} from "./plan";

export type ImportProgress = {
  done: number;
  total: number;
  phase: "scan" | "media" | "notes" | "done";
  label?: string;
};

export type ImportResult = {
  notesWritten: number;
  notesSkipped: number;
  mediaImported: number;
  mediaFailed: number;
  errors: string[];
};

const BODY_SAMPLE_CAP = 200;

export async function scanImportSource(
  sourceRoot: string,
  existingDestPaths: Iterable<string>,
): Promise<ImportPlan> {
  const notes = await listNotesAt(sourceRoot);
  const sourcePaths = notes.map((n) => normalizeRel(n.path));

  const attachmentFiles: string[] = [];
  for (const dir of attachmentDirCandidates()) {
    try {
      const files = await listFilesUnder(sourceRoot, dir);
      for (const f of files) {
        if (f.toLowerCase().endsWith(".md")) continue;
        attachmentFiles.push(normalizeRel(f));
      }
    } catch {
      // missing dir — ignore
    }
  }

  const bodies: Record<string, string> = {};
  let sampled = 0;
  for (const path of sourcePaths) {
    if (sampled >= BODY_SAMPLE_CAP) break;
    try {
      bodies[path] = await readNoteAt(sourceRoot, path);
      sampled += 1;
    } catch {
      // unreadable — skip body analysis
    }
  }

  return buildImportPlan({
    sourcePaths,
    existingDestPaths,
    bodies,
    attachmentFiles,
  });
}

async function ensureParentFolders(destPath: string): Promise<void> {
  const parts = normalizeRel(destPath).split("/");
  if (parts.length <= 1) return;
  let acc = "";
  for (let i = 0; i < parts.length - 1; i += 1) {
    acc = acc ? `${acc}/${parts[i]}` : parts[i]!;
    try {
      await localVault.createFolder(acc);
    } catch {
      // already exists
    }
  }
}

export async function runImportPlan(
  sourceRoot: string,
  plan: ImportPlan,
  onProgress?: (p: ImportProgress) => void,
): Promise<ImportResult> {
  const errors: string[] = [];
  let notesWritten = 0;
  let notesSkipped = 0;
  let mediaImported = 0;
  let mediaFailed = 0;

  const mediaList = dedupeMediaByBasename(plan.mediaCandidates);
  const moves = plan.moves.filter((m) => !m.conflict);
  const total = mediaList.length + moves.length;
  let done = 0;

  const nameToMedia = new Map<string, string>();

  onProgress?.({
    done: 0,
    total,
    phase: "media",
    label: "media",
  });

  for (const cand of mediaList) {
    const probes = [
      cand.sourceRel,
      `attachments/${cand.suggestedName}`,
      `assets/${cand.suggestedName}`,
      cand.suggestedName,
    ];
    const tried = new Set<string>();
    let ok = false;
    for (const rel of probes) {
      const key = normalizeRel(rel).toLowerCase();
      if (tried.has(key)) continue;
      tried.add(key);
      try {
        const dest = await importMediaPath(joinSourcePath(sourceRoot, rel));
        nameToMedia.set(cand.suggestedName.toLowerCase(), dest);
        mediaImported += 1;
        ok = true;
        break;
      } catch {
        // try next probe
      }
    }
    if (!ok) mediaFailed += 1;
    done += 1;
    onProgress?.({
      done,
      total,
      phase: "media",
      label: cand.suggestedName,
    });
  }

  onProgress?.({
    done,
    total,
    phase: "notes",
  });

  for (const move of plan.moves) {
    if (move.conflict) {
      notesSkipped += 1;
      continue;
    }
    try {
      let body = await readNoteAt(sourceRoot, move.sourcePath);
      if (nameToMedia.size > 0) {
        body = rewriteMediaEmbeds(body, nameToMedia);
      }
      await ensureParentFolders(move.destPath);
      await localVault.writeNote(move.destPath, body);
      notesWritten += 1;
    } catch (err) {
      errors.push(
        `${move.sourcePath}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    done += 1;
    onProgress?.({
      done,
      total,
      phase: "notes",
      label: move.destPath,
    });
  }

  onProgress?.({ done: total, total, phase: "done" });

  return {
    notesWritten,
    notesSkipped,
    mediaImported,
    mediaFailed,
    errors,
  };
}
