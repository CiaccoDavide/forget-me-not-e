/** Letterbloom (#131): pure rules for the word-guessing game. */

export const WORD_LENGTH = 5;
export const MAX_GUESSES = 6;

export type Mark = "correct" | "present" | "absent";

/**
 * Mark a guess against the answer. Repeated letters are handled the usual
 * way: exact matches first, then each remaining answer letter can back at
 * most one "present".
 */
export function evaluateGuess(answer: string, guess: string): Mark[] {
  const marks: Mark[] = Array.from({ length: guess.length }, () => "absent");
  const spare = new Map<string, number>();
  for (let i = 0; i < answer.length; i += 1) {
    if (guess[i] === answer[i]) marks[i] = "correct";
    else spare.set(answer[i]!, (spare.get(answer[i]!) ?? 0) + 1);
  }
  for (let i = 0; i < guess.length; i += 1) {
    if (marks[i] === "correct") continue;
    const left = spare.get(guess[i]!) ?? 0;
    if (left > 0) {
      marks[i] = "present";
      spare.set(guess[i]!, left - 1);
    }
  }
  return marks;
}

const RANK: Record<Mark, number> = { absent: 1, present: 2, correct: 3 };

/** Best known state per letter, for the on-screen keyboard. */
export function letterStates(answer: string, guesses: string[]): Record<string, Mark> {
  const out: Record<string, Mark> = {};
  for (const guess of guesses) {
    const marks = evaluateGuess(answer, guess);
    for (let i = 0; i < guess.length; i += 1) {
      const ch = guess[i]!;
      const prev = out[ch];
      if (!prev || RANK[marks[i]!] > RANK[prev]) out[ch] = marks[i]!;
    }
  }
  return out;
}

export type HardModeProblem =
  | { kind: "position"; letter: string; index: number }
  | { kind: "missing"; letter: string };

/** Hard mode: revealed hints must be reused. Null when the guess is fine. */
export function hardModeProblem(
  answer: string,
  guesses: string[],
  next: string,
): HardModeProblem | null {
  for (const guess of guesses) {
    const marks = evaluateGuess(answer, guess);
    for (let i = 0; i < guess.length; i += 1) {
      if (marks[i] === "correct" && next[i] !== guess[i]) {
        return { kind: "position", letter: guess[i]!, index: i };
      }
    }
    const need = new Map<string, number>();
    for (let i = 0; i < guess.length; i += 1) {
      if (marks[i] !== "absent") need.set(guess[i]!, (need.get(guess[i]!) ?? 0) + 1);
    }
    for (const [letter, count] of need) {
      if (next.split(letter).length - 1 < count) return { kind: "missing", letter };
    }
  }
  return null;
}

/** Sorted five-letter words packed back to back; binary search. */
export function isAllowed(packed: string, word: string): boolean {
  if (word.length !== WORD_LENGTH) return false;
  let lo = 0;
  let hi = packed.length / WORD_LENGTH - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const at = packed.slice(mid * WORD_LENGTH, mid * WORD_LENGTH + WORD_LENGTH);
    if (at === word) return true;
    if (at < word) lo = mid + 1;
    else hi = mid - 1;
  }
  return false;
}

function dayNumber(dayKey: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!m) return 0;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}

/** Small integer hash (xmur-style) so neighbouring days land far apart. */
function mix(n: number): number {
  let h = (n ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * The daily word: one per local date, same after restart, no network. Walks
 * a fixed pseudo-random permutation of the answers so a word does not come
 * back until the whole list has been used.
 */
export function dailyAnswer(answers: string[], dayKey: string): string {
  const n = answers.length;
  const day = dayNumber(dayKey);
  const cycle = Math.floor(day / n);
  // Fisher–Yates driven by a per-cycle hash sequence.
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i -= 1) {
    const j = mix(cycle * 0x1f123bb5 + i) % (i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return answers[order[day % n]!]!;
}

export function isWin(answer: string, guesses: string[]): boolean {
  return guesses[guesses.length - 1] === answer;
}

export function isOver(answer: string, guesses: string[]): boolean {
  return isWin(answer, guesses) || guesses.length >= MAX_GUESSES;
}

export function normalizeGuess(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z]/g, "").slice(0, WORD_LENGTH);
}
