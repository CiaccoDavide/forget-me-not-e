/**
 * Morning brief resurfacing: On this day + Rediscover (#120).
 */
import { dailyNotePath } from "../calendar/dailyNote";
import { parseDayKey, dayKey as toDayKey } from "../calendar/dates";

export type ResurfaceCard = {
  path: string;
  label: string;
  /** Short preview (first non-empty lines). */
  preview: string;
  openTasks: number;
  kind: "on_this_day" | "rediscover";
  /** Why it appeared (e.g. "1 year ago"). */
  reason: string;
};

export type ResurfaceModel = {
  onThisDay: ResurfaceCard[];
  rediscover: ResurfaceCard[];
};

export type RediscoverCandidate = {
  path: string;
  modifiedMs: number | null;
  tags: string[];
  inboundLinks: number;
  empty: boolean;
};

const MS_DAY = 86_400_000;
const REDISCOVER_AGE_MS = 90 * MS_DAY;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function shiftCalendarMonths(day: string, deltaMonths: number): string {
  const d = parseDayKey(day);
  const dt = new Date(d.getFullYear(), d.getMonth() + deltaMonths, d.getDate());
  // Clamp overflow (Jan 31 → Feb)
  if (dt.getDate() !== d.getDate()) {
    dt.setDate(0); // last day of previous month
  }
  return toDayKey(dt);
}

export function shiftCalendarYears(day: string, deltaYears: number): string | null {
  const d = parseDayKey(day);
  const y = d.getFullYear() + deltaYears;
  const m = d.getMonth();
  const date = d.getDate();
  const dt = new Date(y, m, date);
  // Feb 29 in a non-leap year → invalid (JS rolls to Mar 1)
  if (dt.getMonth() !== m || dt.getDate() !== date) return null;
  return toDayKey(dt);
}

/** Daily note day-keys for On this day: −7d, −1 month, prior years same MD. */
export function onThisDayKeys(
  today: string,
  opts?: { yearsBack?: number },
): Array<{ dayKey: string; reason: string }> {
  const yearsBack = opts?.yearsBack ?? 12;
  const out: Array<{ dayKey: string; reason: string }> = [];
  const week = (() => {
    const d = parseDayKey(today);
    d.setDate(d.getDate() - 7);
    return toDayKey(d);
  })();
  out.push({ dayKey: week, reason: "1 week ago" });

  const month = shiftCalendarMonths(today, -1);
  out.push({ dayKey: month, reason: "1 month ago" });

  for (let y = 1; y <= yearsBack; y++) {
    const key = shiftCalendarYears(today, -y);
    if (!key) continue;
    out.push({
      dayKey: key,
      reason: y === 1 ? "1 year ago" : `${y} years ago`,
    });
  }
  return out;
}

export function onThisDayDailyPaths(
  today: string,
  noteExists: (path: string) => boolean,
): Array<{ path: string; reason: string; dayKey: string }> {
  const out: Array<{ path: string; reason: string; dayKey: string }> = [];
  for (const row of onThisDayKeys(today)) {
    const path = dailyNotePath(row.dayKey);
    if (!noteExists(path)) continue;
    out.push({ path, reason: row.reason, dayKey: row.dayKey });
  }
  return out;
}

/** Deterministic FNV-1a hash for day-stable picks. */
export function daySeed(day: string, salt = ""): number {
  const s = `${day}\0${salt}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isExcludedPath(path: string): boolean {
  const p = path.replace(/\\/g, "/");
  if (p.startsWith("Clippings/") || p.toLowerCase().startsWith("clippings/")) {
    return true;
  }
  if (p.includes("/.forgetmenote/") || p.startsWith(".forgetmenote/")) return true;
  if (/template/i.test(p) && /templates?\//i.test(p)) return true;
  return false;
}

/**
 * Pick up to `count` rediscover notes, stable for `today`.
 * Weighted toward inbound links and Profile interest tag overlaps.
 */
export function pickRediscover(
  today: string,
  candidates: RediscoverCandidate[],
  opts?: {
    nowMs?: number;
    muted?: Set<string> | string[];
    interestTags?: string[];
    count?: number;
    ageMs?: number;
  },
): string[] {
  const now = opts?.nowMs ?? Date.now();
  const ageMs = opts?.ageMs ?? REDISCOVER_AGE_MS;
  const count = opts?.count ?? 3;
  const muted = new Set(
    [...(opts?.muted ?? [])].map((p) => p.replace(/\\/g, "/").toLowerCase()),
  );
  const interests = new Set(
    (opts?.interestTags ?? []).map((t) => t.replace(/^#/, "").toLowerCase()),
  );

  const pool = candidates.filter((c) => {
    const path = c.path.replace(/\\/g, "/");
    if (muted.has(path.toLowerCase())) return false;
    if (isExcludedPath(path)) return false;
    if (c.empty) return false;
    if (c.modifiedMs == null) return false;
    if (now - c.modifiedMs < ageMs) return false;
    return true;
  });

  const scored = pool.map((c) => {
    let w = 1 + c.inboundLinks;
    for (const tag of c.tags) {
      if (interests.has(tag.replace(/^#/, "").toLowerCase())) w += 3;
    }
    return { path: c.path.replace(/\\/g, "/"), w };
  });

  const rand = mulberry32(daySeed(today, "rediscover"));
  const picked: string[] = [];
  const remaining = [...scored];
  while (picked.length < count && remaining.length > 0) {
    const total = remaining.reduce((s, r) => s + r.w, 0);
    let roll = rand() * total;
    let idx = 0;
    for (let i = 0; i < remaining.length; i++) {
      roll -= remaining[i]!.w;
      if (roll <= 0) {
        idx = i;
        break;
      }
    }
    const [hit] = remaining.splice(idx, 1);
    if (hit) picked.push(hit.path);
  }
  return picked;
}

export function previewFromBody(body: string, maxLines = 2): string {
  const lines = body
    .replace(/^---[\s\S]*?---\r?\n/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  return lines.slice(0, maxLines).join(" · ").slice(0, 160);
}

export function openTaskCount(body: string): number {
  let n = 0;
  for (const line of body.split(/\r?\n/)) {
    if (/^\s*[-*]\s+\[\s\]\s+/.test(line)) n += 1;
  }
  return n;
}

/** Frontmatter `created` / `date` as YYYY-MM-DD when unambiguous — never mtime. */
export function createdDayFromFrontmatter(extra: Record<string, unknown>): string | null {
  for (const key of ["created", "date", "created_at", "createdAt"]) {
    const raw = extra[key];
    if (typeof raw !== "string") continue;
    const m = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1]!;
  }
  return null;
}

export function buildResurface(opts: {
  today: string;
  onThisDay: Array<{
    path: string;
    reason: string;
    preview: string;
    openTasks: number;
  }>;
  rediscover: Array<{
    path: string;
    preview: string;
    openTasks: number;
  }>;
  muted?: Set<string> | string[];
}): ResurfaceModel {
  const muted = new Set(
    [...(opts.muted ?? [])].map((p) => p.replace(/\\/g, "/").toLowerCase()),
  );
  const onThisDay: ResurfaceCard[] = opts.onThisDay
    .filter((r) => !muted.has(r.path.replace(/\\/g, "/").toLowerCase()))
    .map((r) => ({
      path: r.path,
      label: r.path.replace(/^Daily\//i, "").replace(/\.md$/i, ""),
      preview: r.preview,
      openTasks: r.openTasks,
      kind: "on_this_day" as const,
      reason: r.reason,
    }));
  const rediscover: ResurfaceCard[] = opts.rediscover
    .filter((r) => !muted.has(r.path.replace(/\\/g, "/").toLowerCase()))
    .map((r) => ({
      path: r.path,
      label: r.path.replace(/\.md$/i, "").split("/").pop() ?? r.path,
      preview: r.preview,
      openTasks: r.openTasks,
      kind: "rediscover" as const,
      reason: "Rediscover",
    }));
  return { onThisDay, rediscover };
}

export { pad2 };
