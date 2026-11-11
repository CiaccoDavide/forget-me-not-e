/** Review log and stats (#111): due forecast, retention, streak, new-card cap. */
import type { SrsGrade, SrsStateFile } from "./srs";

export type ReviewLogEntry = {
  ts: number;
  cardId: string;
  /** Missing on an undo record. */
  grade?: SrsGrade;
  intervalDays?: number;
  /** The card had never been graded before. */
  isNew?: boolean;
  /** Cancels the latest grade of `cardId`. */
  undo?: boolean;
};

const DAY_MS = 86_400_000;

export function normalizeReviewLog(raw: unknown): ReviewLogEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: ReviewLogEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const e = item as Partial<ReviewLogEntry>;
    const ts = Number(e.ts);
    if (!Number.isFinite(ts) || typeof e.cardId !== "string" || !e.cardId) continue;
    const grade = e.grade;
    const okGrade = grade === "again" || grade === "hard" || grade === "good" || grade === "easy";
    if (!okGrade && e.undo !== true) continue;
    out.push({
      ts,
      cardId: e.cardId,
      ...(okGrade ? { grade } : {}),
      ...(e.isNew === true ? { isNew: true } : {}),
      ...(e.undo === true ? { undo: true } : {}),
    });
  }
  return out;
}

/** Grades that still stand: each undo removes the latest grade of its card. */
export function effectiveReviews(log: readonly ReviewLogEntry[]): ReviewLogEntry[] {
  const out: ReviewLogEntry[] = [];
  for (const entry of log) {
    if (!entry.undo) {
      out.push(entry);
      continue;
    }
    for (let i = out.length - 1; i >= 0; i -= 1) {
      if (out[i]!.cardId === entry.cardId) {
        out.splice(i, 1);
        break;
      }
    }
  }
  return out;
}

function startOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Days from today's local midnight to the day containing `ms` (DST-safe). */
function dayOffset(ms: number, now: number): number {
  return Math.round((startOfDay(ms) - startOfDay(now)) / DAY_MS);
}

/** Share of reviews in the window that were not "Again". */
export function retention(
  reviews: readonly ReviewLogEntry[],
  now: number,
  days = 30,
): { total: number; passed: number; pct: number | null } {
  const recent = reviews.filter((r) => r.grade && dayOffset(r.ts, now) > -days && r.ts <= now);
  const passed = recent.filter((r) => r.grade !== "again").length;
  return {
    total: recent.length,
    passed,
    pct: recent.length ? Math.round((passed / recent.length) * 100) : null,
  };
}

/** Consecutive days with a review, ending today (or yesterday if not yet today). */
export function streakDays(reviews: readonly ReviewLogEntry[], now: number): number {
  const days = new Set(reviews.map((r) => dayOffset(r.ts, now)));
  let at = days.has(0) ? 0 : -1;
  let streak = 0;
  while (days.has(at)) {
    streak += 1;
    at -= 1;
  }
  return streak;
}

export function newCardsToday(reviews: readonly ReviewLogEntry[], now: number): number {
  return reviews.filter((r) => r.isNew && dayOffset(r.ts, now) === 0).length;
}

/** Cards coming due per day; index 0 = today, including overdue and new cards. */
export function dueForecast(
  cards: readonly { id: string }[],
  srs: SrsStateFile,
  now: number,
  days = 30,
): number[] {
  const out = Array.from({ length: days }, () => 0);
  for (const card of cards) {
    const state = srs.cards[card.id];
    const offset = state ? Math.max(0, dayOffset(state.dueMs, now)) : 0;
    if (offset < days) out[offset]! += 1;
  }
  return out;
}

/**
 * Cards to review now: everything due, with never-graded cards limited to
 * what is left of today's allowance. `scopePath` keeps one note's cards.
 */
export function pickDueCards<T extends { id: string; notePath: string }>(
  cards: readonly T[],
  srs: SrsStateFile,
  now: number,
  opts: { scopePath?: string | null; newDoneToday?: number } = {},
): T[] {
  const cap = srs.newPerDay && srs.newPerDay > 0 ? srs.newPerDay : Infinity;
  let allowance = Math.max(0, cap - (opts.newDoneToday ?? 0));
  const out: T[] = [];
  for (const card of cards) {
    if (opts.scopePath && card.notePath !== opts.scopePath) continue;
    const state = srs.cards[card.id];
    if (!state) {
      if (allowance <= 0) continue;
      allowance -= 1;
      out.push(card);
    } else if (state.dueMs <= now) {
      out.push(card);
    }
  }
  return out;
}
