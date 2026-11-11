/**
 * Pure Vault doctor checks (#119) — fixture-friendly, no I/O.
 */
import { parseCardFence, splitCardBlocks } from "../cards/parse";
import { parseHeadings } from "../editor/parseHeadings";
import { EVENT_RE, parseEventMatch } from "../events/parse";
import { parseFrontmatter } from "../meta/frontmatter";
import { createWikiResolver, parseWikiLinks } from "../meta/wiki";
import { DUE_RE, dueIsoToDate } from "../tasks/parse";
import { parseRecurrenceToken } from "../tasks/types";
import { parse as parseYaml } from "yaml";
import type { MediaEntry, NoteEntry } from "./types";
import type { VaultHealthIssue } from "./vaultHealthTypes";

export { type VaultHealthIssue } from "./vaultHealthTypes";

const DAILY_RE = /^Daily\/(\d{4}-\d{2}-\d{2})\.md$/i;
const MEDIA_REF_RE =
  /(?:!\[[^\]]*\]\(|\[[^\]]*\]\(|(?:src|href)=["']|pdf:\s*)(media\/[^\s)"'\]]+)/gi;
const WIKI_FULL_RE =
  /(!)?\[\[([^\]|#]+)(?:#([^\]|]*))?(?:\|([^\]]*))?\]\]/g;
const LOOSE_DUE_RE = /@due\(([^)]*)\)/gi;
const LOOSE_EVENT_RE = /@event\(([^)]*)\)/gi;
const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export const EMPTY_NOTE_AGE_MS = 30 * 86_400_000;

export type NoteWithBody = NoteEntry & { body: string };

function lineOfMatch(body: string, index: number): number {
  return body.slice(0, Math.max(0, index)).split("\n").length - 1;
}

function headingExists(body: string, heading: string): boolean {
  const want = heading.trim().toLowerCase();
  if (!want) return true;
  return parseHeadings(body).some((h) => h.text.toLowerCase() === want);
}

function normalizeMediaHit(raw: string): string {
  const p = raw.replace(/\\/g, "/").replace(/^\.\//, "");
  return p.startsWith("media/") ? p : `media/${p}`;
}

/** Collect media paths referenced in a note body. */
export function collectMediaRefs(body: string): string[] {
  const out: string[] = [];
  const re = new RegExp(MEDIA_REF_RE.source, "gi");
  let match: RegExpExecArray | null;
  while ((match = re.exec(body))) {
    out.push(normalizeMediaHit(match[1] ?? match[0]!));
  }
  return out;
}

export function checkBrokenWikiAndAnchors(
  notePath: string,
  body: string,
  bodiesByPath: Map<string, string>,
  notes: NoteEntry[],
): VaultHealthIssue[] {
  const out: VaultHealthIssue[] = [];
  const resolve = createWikiResolver(notes);
  const re = new RegExp(WIKI_FULL_RE.source, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(body))) {
    const bang = match[1] === "!";
    const target = match[2]!.trim().replace(/\\/g, "/");
    const heading = match[3]?.trim() || "";
    if (!target) continue;
    const resolved = resolve(target);
    const line = lineOfMatch(body, match.index);
    if (!resolved) {
      out.push({
        kind: "broken_wiki",
        severity: "error",
        detail: `${bang ? "!" : ""}[[${target}${heading ? `#${heading}` : ""}]]`,
        notePath,
        line,
        target,
        heading: heading || undefined,
      });
      continue;
    }
    if (heading) {
      const targetBody = bodiesByPath.get(resolved);
      if (targetBody != null && !headingExists(targetBody, heading)) {
        out.push({
          kind: "broken_anchor",
          severity: "warning",
          detail: `[[${target}#${heading}]]`,
          notePath,
          line,
          target,
          heading,
        });
      }
    }
  }
  return out;
}

export function checkMissingMedia(
  notePath: string,
  body: string,
  mediaPaths: Set<string>,
  mediaNames: Set<string>,
): VaultHealthIssue[] {
  const out: VaultHealthIssue[] = [];
  const re = new RegExp(MEDIA_REF_RE.source, "gi");
  let match: RegExpExecArray | null;
  while ((match = re.exec(body))) {
    const path = normalizeMediaHit(match[1] ?? match[0]!);
    const name = path.split("/").pop() ?? path;
    if (!mediaPaths.has(path) && !mediaNames.has(name)) {
      out.push({
        kind: "missing_media",
        severity: "error",
        detail: path,
        notePath,
        line: lineOfMatch(body, match.index),
        mediaPath: path,
      });
    }
  }
  return out;
}

export function checkMalformedMarkers(
  notePath: string,
  body: string,
): VaultHealthIssue[] {
  const out: VaultHealthIssue[] = [];
  const dueRe = new RegExp(LOOSE_DUE_RE.source, "gi");
  let match: RegExpExecArray | null;
  while ((match = dueRe.exec(body))) {
    const raw = match[0];
    const strict = raw.match(DUE_RE);
    const iso = strict?.[1];
    const every = strict?.[2];
    let bad = !strict || !iso || !dueIsoToDate(iso);
    if (!bad && every && !parseRecurrenceToken(every)) bad = true;
    if (bad) {
      out.push({
        kind: "malformed_marker",
        severity: "warning",
        detail: raw,
        notePath,
        line: lineOfMatch(body, match.index),
      });
    }
  }
  const evRe = new RegExp(LOOSE_EVENT_RE.source, "gi");
  while ((match = evRe.exec(body))) {
    const raw = match[0];
    const strict = new RegExp(EVENT_RE.source, "i").exec(raw);
    const parsed = strict ? parseEventMatch(strict) : null;
    const everyTok = strict?.[4];
    let bad = !parsed;
    if (!bad && everyTok && !parseRecurrenceToken(everyTok)) bad = true;
    if (!bad && strict?.[2] && strict?.[3]) {
      const [sh, sm] = strict[2].split(":").map(Number);
      const [eh, em] = strict[3].split(":").map(Number);
      if (eh * 60 + em <= sh * 60 + sm) bad = true;
    }
    if (bad) {
      out.push({
        kind: "malformed_marker",
        severity: "warning",
        detail: raw,
        notePath,
        line: lineOfMatch(body, match.index),
      });
    }
  }
  return out;
}

export function checkCards(
  notePath: string,
  body: string,
): VaultHealthIssue[] {
  const out: VaultHealthIssue[] = [];
  const fronts = new Map<string, number>();
  for (const seg of splitCardBlocks(body)) {
    if (seg.type !== "card") continue;
    const raw = seg.raw;
    const fence = parseCardFence(raw);
    if (!fence || fence.cards.length === 0 || seg.error) {
      out.push({
        kind: "bad_card",
        severity: "warning",
        detail: "tmn-card fence missing --- separator or empty front",
        notePath,
      });
      continue;
    }
    for (const card of fence.cards) {
      const front = card.front.trim();
      if (!front) {
        out.push({
          kind: "bad_card",
          severity: "warning",
          detail: "tmn-card with empty front",
          notePath,
        });
        continue;
      }
      const key = front.toLowerCase();
      const n = (fronts.get(key) ?? 0) + 1;
      fronts.set(key, n);
      if (n > 1) {
        out.push({
          kind: "bad_card",
          severity: "info",
          detail: `Duplicate card front: ${front.slice(0, 80)}`,
          notePath,
        });
      }
    }
  }
  return out;
}

export function checkFrontmatter(
  notePath: string,
  body: string,
): VaultHealthIssue[] {
  const out: VaultHealthIssue[] = [];
  const fm = body.match(FM_RE);
  if (!fm) return out;
  let data: unknown;
  try {
    data = parseYaml(fm[1]!);
  } catch {
    out.push({
      kind: "bad_frontmatter",
      severity: "warning",
      detail: "Unparseable YAML frontmatter",
      notePath,
      line: 0,
    });
    return out;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return out;
  const obj = data as Record<string, unknown>;
  if (
    obj.tags != null &&
    !Array.isArray(obj.tags) &&
    typeof obj.tags !== "string"
  ) {
    out.push({
      kind: "bad_frontmatter",
      severity: "warning",
      detail: "`tags` should be a list or string",
      notePath,
      line: 0,
    });
  }
  if (Array.isArray(obj.category) && obj.category.length > 1) {
    out.push({
      kind: "bad_frontmatter",
      severity: "warning",
      detail: "Multiple `category` values",
      notePath,
      line: 0,
    });
  }
  return out;
}

export function checkEmptyNote(
  note: NoteWithBody,
  nowMs: number,
  ageMs = EMPTY_NOTE_AGE_MS,
): VaultHealthIssue | null {
  const { body: stripped } = parseFrontmatter(note.body);
  const text = stripped.replace(/^#\s+[^\n]+\n?/, "").trim();
  const age = note.modifiedMs != null ? nowMs - note.modifiedMs : 0;
  if (text || age < ageMs) return null;
  return {
    kind: "empty_note",
    severity: "info",
    detail: "Empty or title-only note older than 30 days",
    notePath: note.path.replace(/\\/g, "/"),
  };
}

/** Full pure scan over in-memory notes + media. */
export function scanVaultBodies(
  notes: NoteWithBody[],
  media: MediaEntry[],
  opts?: { nowMs?: number; emptyAgeMs?: number },
): VaultHealthIssue[] {
  const now = opts?.nowMs ?? Date.now();
  const emptyAge = opts?.emptyAgeMs ?? EMPTY_NOTE_AGE_MS;
  const mediaPaths = new Set(media.map((m) => m.path.replace(/\\/g, "/")));
  const mediaNames = new Set(media.map((m) => m.name));
  const list: NoteEntry[] = notes.map(({ path, name, modifiedMs }) => ({
    path,
    name,
    modifiedMs,
  }));
  const bodiesByPath = new Map(
    notes.map((n) => [n.path.replace(/\\/g, "/"), n.body] as const),
  );
  // Also key by original path
  for (const n of notes) bodiesByPath.set(n.path, n.body);

  const out: VaultHealthIssue[] = [];
  const seenDaily = new Map<string, string[]>();
  const byLower = new Map<string, string[]>();
  const referencedMedia = new Set<string>();
  const outbound = new Map<string, number>();
  const inbound = new Map<string, number>();
  const resolve = createWikiResolver(list);

  for (const note of notes) {
    const norm = note.path.replace(/\\/g, "/");
    const lower = norm.toLowerCase();
    const caseArr = byLower.get(lower) ?? [];
    caseArr.push(norm);
    byLower.set(lower, caseArr);

    const daily = norm.match(DAILY_RE);
    if (daily) {
      const day = daily[1]!;
      const d = seenDaily.get(day) ?? [];
      d.push(norm);
      seenDaily.set(day, d);
    }

    out.push(
      ...checkBrokenWikiAndAnchors(norm, note.body, bodiesByPath, list),
      ...checkMissingMedia(norm, note.body, mediaPaths, mediaNames),
      ...checkMalformedMarkers(norm, note.body),
      ...checkCards(norm, note.body),
      ...checkFrontmatter(norm, note.body),
    );

    const empty = checkEmptyNote({ ...note, path: norm }, now, emptyAge);
    if (empty) out.push(empty);

    for (const t of parseWikiLinks(note.body)) {
      outbound.set(norm, (outbound.get(norm) ?? 0) + 1);
      const resolved = resolve(t);
      if (resolved) {
        const key = resolved.replace(/\\/g, "/");
        inbound.set(key, (inbound.get(key) ?? 0) + 1);
      }
    }

    for (const path of collectMediaRefs(note.body)) {
      referencedMedia.add(path);
    }
    for (const item of media) {
      if (note.body.includes(item.path) || note.body.includes(item.name)) {
        referencedMedia.add(item.path.replace(/\\/g, "/"));
      }
    }
  }

  for (const note of notes) {
    const norm = note.path.replace(/\\/g, "/");
    const { meta } = parseFrontmatter(note.body);
    if (meta.tags.length > 0) continue;
    if ((outbound.get(norm) ?? 0) > 0) continue;
    if ((inbound.get(norm) ?? 0) > 0) continue;
    out.push({
      kind: "orphan_note",
      severity: "info",
      detail: "No wiki links in or out, and no tags",
      notePath: norm,
    });
  }

  for (const [day, paths] of seenDaily) {
    if (paths.length > 1) {
      out.push({
        kind: "duplicate_daily",
        severity: "error",
        detail: `${day}: ${paths.join(", ")}`,
        paths: [...paths],
      });
    }
  }

  for (const [, paths] of byLower) {
    const unique = [...new Set(paths)];
    if (unique.length > 1) {
      out.push({
        kind: "case_collision",
        severity: "error",
        detail: unique.join(" ↔ "),
        paths: unique,
      });
    }
  }

  for (const item of media) {
    const p = item.path.replace(/\\/g, "/");
    if (
      !referencedMedia.has(p) &&
      ![...referencedMedia].some((r) => r.endsWith(item.name))
    ) {
      out.push({
        kind: "orphan_media",
        severity: "warning",
        detail: p,
        mediaPath: p,
      });
    }
  }

  return out;
}

/** Strip broken `#heading` anchors from wiki / transclusion links. */
export function stripBrokenAnchorsInBody(
  body: string,
  broken: Array<{ target: string; heading: string }>,
): string {
  if (broken.length === 0) return body;
  const keys = new Set(
    broken.map(
      (b) =>
        `${b.target.trim().toLowerCase()}#${b.heading.trim().toLowerCase()}`,
    ),
  );
  return body.replace(
    WIKI_FULL_RE,
    (full, bang: string | undefined, target: string, heading: string | undefined, alias: string | undefined) => {
      if (!heading) return full;
      const key = `${target.trim().toLowerCase()}#${heading.trim().toLowerCase()}`;
      if (!keys.has(key)) return full;
      const prefix = bang === "!" ? "!" : "";
      const a = alias ? `|${alias}` : "";
      return `${prefix}[[${target.trim()}${a}]]`;
    },
  );
}

/** Match Rust `history_key` for stale-history detection. */
export async function historyKeyForPath(relative: string): Promise<string> {
  const normalized = relative.replace(/\\/g, "/");
  const legacy = normalized
    .split("")
    .map((c) =>
      /[A-Za-z0-9\-_.]/.test(c) ? c : "_",
    )
    .join("");
  const buf = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest("SHA-256", buf);
  const bytes = new Uint8Array(digest);
  const hash = [...bytes.slice(0, 6)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${legacy}-${hash}`;
}
