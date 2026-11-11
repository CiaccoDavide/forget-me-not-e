/** SM-2-ish scheduling for flashcards. */

export type SrsGrade = "again" | "hard" | "good" | "easy";

export type SrsCardState = {
  ease: number;
  intervalDays: number;
  repetitions: number;
  dueMs: number;
  /** Note and front the card had when last graded, so its progress can
   * follow it when the front is edited (#111). */
  note?: string;
  front?: string;
};

export type SrsStateFile = {
  version: number;
  cards: Record<string, SrsCardState>;
  /** Most new (never graded) cards introduced per day; 0 or missing = no cap. */
  newPerDay?: number;
};

const MIN_EASE = 1.3;
const DEFAULT_EASE = 2.5;
const DAY_MS = 86_400_000;

export const SRS_VERSION = 2;

export function emptySrsState(): SrsStateFile {
  return { version: SRS_VERSION, cards: {} };
}

export function defaultCardState(now = Date.now()): SrsCardState {
  return {
    ease: DEFAULT_EASE,
    intervalDays: 0,
    repetitions: 0,
    dueMs: now,
  };
}

export function isDue(state: SrsCardState | undefined, now = Date.now()): boolean {
  if (!state) return true;
  return state.dueMs <= now;
}

function clampEase(ease: number): number {
  return Math.max(MIN_EASE, Math.round(ease * 100) / 100);
}

/**
 * Classic SM-2 mapped to Again/Hard/Good/Easy.
 * Again resets; Hard/Good/Easy advance with ease tweaks.
 */
export function gradeCard(
  prev: SrsCardState | undefined,
  grade: SrsGrade,
  now = Date.now(),
): SrsCardState {
  const cur = prev ?? defaultCardState(now);
  let { ease, intervalDays, repetitions } = cur;
  const keep = { ...(cur.note ? { note: cur.note } : {}), ...(cur.front ? { front: cur.front } : {}) };

  if (grade === "again") {
    repetitions = 0;
    intervalDays = 0;
    ease = clampEase(ease - 0.2);
    return {
      ...keep,
      ease,
      intervalDays,
      repetitions,
      dueMs: now + 10 * 60 * 1000, // 10 minutes
    };
  }

  if (grade === "hard") {
    ease = clampEase(ease - 0.15);
    if (repetitions === 0) {
      intervalDays = 1;
      repetitions = 1;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * 1.2));
      repetitions += 1;
    }
  } else if (grade === "good") {
    if (repetitions === 0) {
      intervalDays = 1;
      repetitions = 1;
    } else if (repetitions === 1) {
      intervalDays = 6;
      repetitions = 2;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * ease));
      repetitions += 1;
    }
  } else {
    // easy
    ease = clampEase(ease + 0.15);
    if (repetitions === 0) {
      intervalDays = 3;
      repetitions = 1;
    } else if (repetitions === 1) {
      intervalDays = 8;
      repetitions = 2;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * ease * 1.3));
      repetitions += 1;
    }
  }

  return {
    ...keep,
    ease,
    intervalDays,
    repetitions,
    dueMs: now + intervalDays * DAY_MS,
  };
}

export function normalizeSrsFile(raw: unknown): SrsStateFile {
  if (!raw || typeof raw !== "object") return emptySrsState();
  const obj = raw as { version?: unknown; cards?: unknown };
  const cards: Record<string, SrsCardState> = {};
  if (obj.cards && typeof obj.cards === "object") {
    for (const [id, v] of Object.entries(
      obj.cards as Record<string, unknown>,
    )) {
      if (!v || typeof v !== "object") continue;
      const c = v as Partial<SrsCardState>;
      const ease = Number(c.ease);
      const intervalDays = Number(c.intervalDays);
      const repetitions = Number(c.repetitions);
      const dueMs = Number(c.dueMs);
      if (
        !Number.isFinite(ease) ||
        !Number.isFinite(intervalDays) ||
        !Number.isFinite(repetitions) ||
        !Number.isFinite(dueMs)
      ) {
        continue;
      }
      cards[id] = {
        ease: clampEase(ease),
        intervalDays: Math.max(0, intervalDays),
        repetitions: Math.max(0, Math.floor(repetitions)),
        dueMs,
        ...(typeof c.note === "string" && c.note ? { note: c.note } : {}),
        ...(typeof c.front === "string" && c.front ? { front: c.front } : {}),
      };
    }
  }
  const cap = Number((obj as { newPerDay?: unknown }).newPerDay);
  return {
    version: SRS_VERSION,
    cards,
    ...(Number.isInteger(cap) && cap > 0 ? { newPerDay: cap } : {}),
  };
}

const FRONT_KEEP = 200;

/** What a card looked like when graded, stored with its state. */
export function cardIdentity(card: { notePath: string; front: string }): { note: string; front: string } {
  return { note: card.notePath, front: card.front.slice(0, FRONT_KEEP) };
}

/** 1 = identical, 0 = nothing in common (edit distance over the longer length). */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const s = a.slice(0, FRONT_KEEP);
  const t = b.slice(0, FRONT_KEEP);
  if (!s.length || !t.length) return 0;
  let prev = Array.from({ length: t.length + 1 }, (_, j) => j);
  for (let i = 1; i <= s.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= t.length; j += 1) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (s[i - 1] === t[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return 1 - prev[t.length]! / Math.max(s.length, t.length);
}

const CARRY_THRESHOLD = 0.8;

type CardRef = { id: string; legacyId: string | null; notePath: string; front: string };

/**
 * Move progress to the cards' current ids (#111):
 * 1. from the old position-based id, and
 * 2. from a state that lost its card, when a card in the same note has a
 *    nearly identical front (a typo fix must not reset the card).
 */
export function migrateSrsIds(
  file: SrsStateFile,
  cards: readonly CardRef[],
): { file: SrsStateFile; changed: boolean } {
  const next = { ...file.cards };
  let changed = false;
  const live = new Set(cards.map((c) => c.id));

  for (const card of cards) {
    if (next[card.id] || !card.legacyId || !next[card.legacyId] || live.has(card.legacyId)) continue;
    next[card.id] = { ...next[card.legacyId]!, ...cardIdentity(card) };
    delete next[card.legacyId];
    changed = true;
  }

  const orphans = Object.entries(next).filter(([id, st]) => !live.has(id) && st.note && st.front);
  if (orphans.length > 0) {
    const taken = new Set<string>();
    for (const card of cards) {
      if (next[card.id]) continue;
      let best: { id: string; score: number } | null = null;
      let tie = false;
      for (const [id, st] of orphans) {
        if (taken.has(id) || st.note !== card.notePath) continue;
        const score = similarity(st.front!, card.front);
        if (score < CARRY_THRESHOLD) continue;
        if (!best || score > best.score) {
          best = { id, score };
          tie = false;
        } else if (score === best.score) tie = true;
      }
      if (!best || tie) continue;
      next[card.id] = { ...next[best.id]!, ...cardIdentity(card) };
      delete next[best.id];
      taken.add(best.id);
      changed = true;
    }
  }

  return { file: changed ? { ...file, cards: next } : file, changed };
}
