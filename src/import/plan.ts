/** Pure Obsidian / Logseq → Forget me not(e) path planning. */

import { dailyNotePath } from "../calendar/dailyNote";
import { weeklyNotePath } from "../calendar/weeklyNote";

export type ImportFlavor = "obsidian" | "logseq" | "plain";

export type ImportNoteKind = "daily" | "weekly" | "note";

export type ClassifiedNote = {
  sourcePath: string;
  destPath: string;
  kind: ImportNoteKind;
  dateKey?: string;
};

export type ImportUnknown = {
  path: string;
  kind: "dataview" | "embed";
  detail: string;
};

export type ImportMediaCandidate = {
  /** Absolute or vault-relative source path hint (joined with sourceRoot at run). */
  sourceRel: string;
  suggestedName: string;
};

export type ImportMove = ClassifiedNote & {
  conflict: boolean;
};

export type ImportPlan = {
  flavor: ImportFlavor;
  moves: ImportMove[];
  skippedConfig: string[];
  unknowns: ImportUnknown[];
  mediaCandidates: ImportMediaCandidate[];
  counts: {
    total: number;
    daily: number;
    weekly: number;
    note: number;
    conflicts: number;
    unknowns: number;
    media: number;
  };
};

const DAY_ISO = /^(\d{4}-\d{2}-\d{2})\.md$/i;
const DAY_LOGSEQ = /^(\d{4})_(\d{2})_(\d{2})\.md$/i;
const WEEK_ISO = /^(\d{4}-W\d{2})\.md$/i;

const SKIP_PREFIXES = [
  ".obsidian/",
  ".trash/",
  ".git/",
  "node_modules/",
  "logseq/",
];

const DATAVIEW_FENCE_RE = /^```\s*dataview(?:js)?\b/im;
const EMBED_RE = /!\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
const MEDIA_EXT_RE =
  /\.(png|jpe?g|gif|webp|svg|pdf|mp3|m4a|wav|mp4|mov|webm)$/i;

export function normalizeRel(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\.\//, "");
}

export function shouldSkipSourcePath(rel: string): boolean {
  const p = normalizeRel(rel);
  if (p.startsWith(".")) {
    const first = p.split("/")[0] ?? "";
    if (first.startsWith(".")) return true;
  }
  return SKIP_PREFIXES.some(
    (pre) => p === pre.slice(0, -1) || p.startsWith(pre),
  );
}

export function detectImportFlavor(paths: string[]): ImportFlavor {
  const norms = paths.map(normalizeRel);
  const hasJournals = norms.some(
    (p) => p === "journals" || p.startsWith("journals/"),
  );
  const hasLogseq = norms.some(
    (p) => p === "logseq" || p.startsWith("logseq/") || p.includes("/logseq/"),
  );
  if (hasJournals || hasLogseq) return "logseq";
  const hasObsidianHint = norms.some(
    (p) =>
      p.startsWith(".obsidian/") ||
      p.startsWith("attachments/") ||
      p.startsWith("Journal/") ||
      p.startsWith("Journals/") ||
      p.startsWith("Daily/"),
  );
  if (hasObsidianHint) return "obsidian";
  // Bare YYYY-MM-DD.md anywhere → treat as obsidian-ish
  if (norms.some((p) => DAY_ISO.test(p.split("/").pop() ?? ""))) {
    return "obsidian";
  }
  return "plain";
}

function basename(rel: string): string {
  const parts = normalizeRel(rel).split("/");
  return parts[parts.length - 1] ?? rel;
}

function parentDir(rel: string): string {
  const p = normalizeRel(rel);
  const i = p.lastIndexOf("/");
  return i >= 0 ? p.slice(0, i) : "";
}

export function classifyNotePath(relRaw: string): ClassifiedNote | null {
  const sourcePath = normalizeRel(relRaw);
  if (shouldSkipSourcePath(sourcePath)) return null;
  if (!sourcePath.toLowerCase().endsWith(".md")) return null;

  const base = basename(sourcePath);
  const dir = parentDir(sourcePath).toLowerCase();

  // Logseq journals/yyyy_mm_dd.md
  const logseqDay = base.match(DAY_LOGSEQ);
  if (logseqDay && (dir === "journals" || dir.endsWith("/journals"))) {
    const key = `${logseqDay[1]}-${logseqDay[2]}-${logseqDay[3]}`;
    return {
      sourcePath,
      destPath: dailyNotePath(key),
      kind: "daily",
      dateKey: key,
    };
  }

  // ISO day filename → Daily/ when bare, under Daily/Journal(s), or journals/
  const day = base.match(DAY_ISO);
  if (day) {
    const key = day[1]!;
    const inDailyFolder =
      !dir ||
      dir === "daily" ||
      dir === "journal" ||
      dir === "journals" ||
      dir.endsWith("/daily") ||
      dir.endsWith("/journal") ||
      dir.endsWith("/journals");
    if (inDailyFolder) {
      return {
        sourcePath,
        destPath: dailyNotePath(key),
        kind: "daily",
        dateKey: key,
      };
    }
  }

  // ISO week
  const week = base.match(WEEK_ISO);
  if (week) {
    const key = week[1]!;
    return {
      sourcePath,
      destPath: weeklyNotePath(key),
      kind: "weekly",
      dateKey: key,
    };
  }

  // Already Daily/YYYY-MM-DD.md with odd casing
  const dailyMatch = sourcePath.match(/^Daily\/(\d{4}-\d{2}-\d{2})\.md$/i);
  if (dailyMatch) {
    const key = dailyMatch[1]!;
    return {
      sourcePath,
      destPath: dailyNotePath(key),
      kind: "daily",
      dateKey: key,
    };
  }

  const weeklyMatch = sourcePath.match(/^Weekly\/(\d{4}-W\d{2})\.md$/i);
  if (weeklyMatch) {
    const key = weeklyMatch[1]!;
    return {
      sourcePath,
      destPath: weeklyNotePath(key),
      kind: "weekly",
      dateKey: key,
    };
  }

  return {
    sourcePath,
    destPath: sourcePath,
    kind: "note",
  };
}

export function scanBodyUnknowns(
  path: string,
  body: string,
): ImportUnknown[] {
  const out: ImportUnknown[] = [];
  if (DATAVIEW_FENCE_RE.test(body)) {
    out.push({
      path,
      kind: "dataview",
      detail: "dataview / dataviewjs fence",
    });
  }
  EMBED_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = EMBED_RE.exec(body))) {
    const target = (m[1] ?? "").trim();
    if (!target) continue;
    if (MEDIA_EXT_RE.test(target)) {
      // Media embeds are handled as candidates, not unknowns
      continue;
    }
    // Note embeds / unresolved — report as embed for awareness
    out.push({
      path,
      kind: "embed",
      detail: `![[${target}]]`,
    });
  }
  return out;
}

export function collectMediaEmbeds(body: string): string[] {
  const names: string[] = [];
  EMBED_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = EMBED_RE.exec(body))) {
    const target = (m[1] ?? "").trim().replace(/\\/g, "/");
    if (!target || !MEDIA_EXT_RE.test(target)) continue;
    const base = target.split("/").pop() ?? target;
    names.push(base);
  }
  return names;
}

export type BuildImportPlanInput = {
  sourcePaths: string[];
  existingDestPaths: Iterable<string>;
  /** Optional bodies keyed by source path (for unknowns + media embeds). */
  bodies?: Record<string, string>;
  /** Relative files found under attachments/assets (optional). */
  attachmentFiles?: string[];
};

export function buildImportPlan(input: BuildImportPlanInput): ImportPlan {
  const existing = new Set(
    [...input.existingDestPaths].map((p) => normalizeRel(p)),
  );
  const skippedConfig: string[] = [];
  const moves: ImportMove[] = [];
  const unknowns: ImportUnknown[] = [];
  const mediaSeen = new Set<string>();
  const mediaCandidates: ImportMediaCandidate[] = [];

  const addMedia = (sourceRel: string, suggestedName: string) => {
    const key = normalizeRel(sourceRel).toLowerCase();
    if (mediaSeen.has(key)) return;
    mediaSeen.add(key);
    mediaCandidates.push({ sourceRel: normalizeRel(sourceRel), suggestedName });
  };

  for (const raw of input.sourcePaths) {
    const rel = normalizeRel(raw);
    if (shouldSkipSourcePath(rel)) {
      skippedConfig.push(rel);
      continue;
    }
    const classified = classifyNotePath(rel);
    if (!classified) {
      skippedConfig.push(rel);
      continue;
    }
    moves.push({
      ...classified,
      conflict: existing.has(normalizeRel(classified.destPath)),
    });

    const body = input.bodies?.[rel] ?? input.bodies?.[raw];
    if (body) {
      unknowns.push(...scanBodyUnknowns(rel, body));
      for (const name of collectMediaEmbeds(body)) {
        // Planner records basename; executor probes attachments/assets/bare.
        addMedia(`attachments/${name}`, name);
      }
    }
  }

  for (const att of input.attachmentFiles ?? []) {
    const rel = normalizeRel(att);
    const name = basename(rel);
    addMedia(rel, name);
  }

  // Deduplicate media to unique suggested names preferring first path
  const uniqueMedia: ImportMediaCandidate[] = [];
  const byName = new Set<string>();
  for (const c of mediaCandidates) {
    // When we added attachments + assets + bare for same basename, keep all
    // distinct sourceRels but executor will soft-fail missing ones.
    const k = c.sourceRel.toLowerCase();
    if (byName.has(k)) continue;
    byName.add(k);
    uniqueMedia.push(c);
  }

  let daily = 0;
  let weekly = 0;
  let note = 0;
  let conflicts = 0;
  for (const m of moves) {
    if (m.kind === "daily") daily += 1;
    else if (m.kind === "weekly") weekly += 1;
    else note += 1;
    if (m.conflict) conflicts += 1;
  }

  return {
    flavor: detectImportFlavor(input.sourcePaths),
    moves,
    skippedConfig,
    unknowns,
    mediaCandidates: uniqueMedia,
    counts: {
      total: moves.length,
      daily,
      weekly,
      note,
      conflicts,
      unknowns: unknowns.length,
      media: uniqueMedia.length,
    },
  };
}

/** Rewrite `![[file.ext]]` → `![](media/destName)` when mapping known. */
export function rewriteMediaEmbeds(
  body: string,
  nameToMediaPath: Map<string, string>,
): string {
  return body.replace(
    EMBED_RE,
    (full, target: string) => {
      const t = (target ?? "").trim().replace(/\\/g, "/");
      const base = (t.split("/").pop() ?? t).toLowerCase();
      const dest = nameToMediaPath.get(base) ?? nameToMediaPath.get(t.toLowerCase());
      if (!dest) return full;
      return `![](${dest})`;
    },
  );
}
