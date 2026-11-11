/** Sudoku (#134): seeded generator with exactly one solution, and helpers. */

export type Grid = number[]; // 81 cells, 0 = empty
export type Difficulty = "easy" | "medium" | "hard";

/** Clues left on the board per difficulty. */
export const CLUES: Record<Difficulty, number> = { easy: 40, medium: 32, hard: 27 };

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

function shuffled<T>(items: T[], rand: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** The 20 cells sharing a row, column or box with each cell. */
export const PEERS: number[][] = Array.from({ length: 81 }, (_, i) => {
  const r = Math.floor(i / 9);
  const c = i % 9;
  const set = new Set<number>();
  for (let k = 0; k < 9; k += 1) {
    set.add(r * 9 + k);
    set.add(k * 9 + c);
  }
  const br = r - (r % 3);
  const bc = c - (c % 3);
  for (let dr = 0; dr < 3; dr += 1) for (let dc = 0; dc < 3; dc += 1) set.add((br + dr) * 9 + bc + dc);
  set.delete(i);
  return [...set];
});

/** Bitmask of digits still possible in a cell (bit d set = digit d allowed). */
export function candidates(grid: Grid, idx: number): number {
  let mask = 0x3fe;
  for (const p of PEERS[idx]!) {
    const v = grid[p]!;
    if (v) mask &= ~(1 << v);
  }
  return mask;
}

function bitCount(mask: number): number {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n += 1;
  return n;
}

/** Number of solutions, stopping at `limit`. Optionally writes one solution. */
export function countSolutions(grid: Grid, limit = 2, order?: number[]): number {
  const g = grid.slice();
  let count = 0;
  const solve = (): void => {
    if (count >= limit) return;
    let best = -1;
    let bestMask = 0;
    let bestN = 10;
    for (let i = 0; i < 81; i += 1) {
      if (g[i]) continue;
      const mask = candidates(g, i);
      const n = bitCount(mask);
      if (n === 0) return;
      if (n < bestN) {
        best = i;
        bestMask = mask;
        bestN = n;
        if (n === 1) break;
      }
    }
    if (best < 0) {
      count += 1;
      return;
    }
    for (const d of order ?? [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      if (!(bestMask & (1 << d))) continue;
      g[best] = d;
      solve();
      if (count >= limit) return;
    }
    g[best] = 0;
  };
  solve();
  return count;
}

/** A solved grid, or null when the puzzle has no solution. */
export function solve(grid: Grid, order?: number[]): Grid | null {
  const g = grid.slice();
  const fill = (): boolean => {
    let best = -1;
    let bestMask = 0;
    let bestN = 10;
    for (let i = 0; i < 81; i += 1) {
      if (g[i]) continue;
      const mask = candidates(g, i);
      const n = bitCount(mask);
      if (n === 0) return false;
      if (n < bestN) {
        best = i;
        bestMask = mask;
        bestN = n;
      }
    }
    if (best < 0) return true;
    for (const d of order ?? [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      if (!(bestMask & (1 << d))) continue;
      g[best] = d;
      if (fill()) return true;
    }
    g[best] = 0;
    return false;
  };
  return fill() ? g : null;
}

export type Puzzle = { puzzle: Grid; solution: Grid };

/** Seeded puzzle with exactly one solution. */
export function generate(seed: number, difficulty: Difficulty): Puzzle {
  const rand = mulberry32(seed);
  const solution = solve(Array(81).fill(0), shuffled([1, 2, 3, 4, 5, 6, 7, 8, 9], rand))!;
  const puzzle = solution.slice();
  let clues = 81;
  const target = CLUES[difficulty];
  for (const idx of shuffled([...Array(81).keys()], rand)) {
    if (clues <= target) break;
    const keep = puzzle[idx]!;
    puzzle[idx] = 0;
    if (countSolutions(puzzle, 2) === 1) clues -= 1;
    else puzzle[idx] = keep;
  }
  return { puzzle, solution };
}

export function dailySeed(dayKey: string, difficulty: Difficulty): number {
  let h = 2166136261;
  for (const ch of `${dayKey}:${difficulty}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Cells whose value clashes with a peer. */
export function conflicts(grid: Grid): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < 81; i += 1) {
    const v = grid[i]!;
    if (!v) continue;
    for (const p of PEERS[i]!) {
      if (grid[p] === v) {
        out.add(i);
        break;
      }
    }
  }
  return out;
}

export function isSolved(grid: Grid): boolean {
  return grid.every((v) => v > 0) && conflicts(grid).size === 0;
}

/**
 * Hint: prefer a cell a player could work out now (only one digit fits);
 * otherwise any empty or wrong cell. Returns the cell and its digit.
 */
export function hint(values: Grid, solution: Grid): { idx: number; digit: number } | null {
  let fallback = -1;
  for (let i = 0; i < 81; i += 1) {
    if (values[i] === solution[i]) continue;
    if (values[i] === 0 && bitCount(candidates(values, i)) === 1) {
      return { idx: i, digit: solution[i]! };
    }
    if (fallback < 0) fallback = i;
  }
  return fallback < 0 ? null : { idx: fallback, digit: solution[fallback]! };
}
