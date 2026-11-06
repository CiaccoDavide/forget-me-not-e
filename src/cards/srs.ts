/** SM-2-ish scheduling for flashcards. */

export type SrsGrade = "again" | "hard" | "good" | "easy";

export type SrsCardState = {
  ease: number;
  intervalDays: number;
  repetitions: number;
  dueMs: number;
};

export type SrsStateFile = {
  version: 1;
  cards: Record<string, SrsCardState>;
};

const MIN_EASE = 1.3;
const DEFAULT_EASE = 2.5;
const DAY_MS = 86_400_000;

export function emptySrsState(): SrsStateFile {
  return { version: 1, cards: {} };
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

  if (grade === "again") {
    repetitions = 0;
    intervalDays = 0;
    ease = clampEase(ease - 0.2);
    return {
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
      };
    }
  }
  return { version: 1, cards };
}
