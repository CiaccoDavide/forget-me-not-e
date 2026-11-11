/** Clear the meadow (#132): pure rules for the mine-clearing grid puzzle. */

export type Cell = { mine: boolean; adj: number; open: boolean; flag: boolean };
export type BoardState = "ready" | "playing" | "won" | "lost";
export type Board = {
  w: number;
  h: number;
  mines: number;
  seed: number;
  noGuess: boolean;
  state: BoardState;
  cells: Cell[];
  /** Index of the mine that ended the game, when lost. */
  hit: number | null;
};

export const SIZES = {
  small: { w: 9, h: 9, mines: 10 },
  medium: { w: 16, h: 16, mines: 40 },
  large: { w: 30, h: 16, mines: 99 },
} as const;
export type SizeId = keyof typeof SIZES;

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

export function neighbors(w: number, h: number, idx: number): number[] {
  const x = idx % w;
  const y = (idx - x) / w;
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < w && ny >= 0 && ny < h) out.push(ny * w + nx);
    }
  }
  return out;
}

export function createBoard(
  size: { w: number; h: number; mines: number },
  seed: number,
  noGuess = false,
): Board {
  const mines = Math.max(1, Math.min(size.mines, size.w * size.h - 9));
  return {
    w: size.w,
    h: size.h,
    mines,
    seed: seed >>> 0,
    noGuess,
    state: "ready",
    hit: null,
    cells: Array.from({ length: size.w * size.h }, () => ({
      mine: false,
      adj: 0,
      open: false,
      flag: false,
    })),
  };
}

/** Mine layout that keeps `first` and its neighbours clear. */
export function layMines(
  w: number,
  h: number,
  mines: number,
  seed: number,
  first: number,
): boolean[] {
  const safe = new Set([first, ...neighbors(w, h, first)]);
  const pool: number[] = [];
  for (let i = 0; i < w * h; i += 1) if (!safe.has(i)) pool.push(i);
  const rand = mulberry32(seed);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  const layout = Array.from({ length: w * h }, () => false);
  for (const idx of pool.slice(0, mines)) layout[idx] = true;
  return layout;
}

function adjacency(w: number, h: number, layout: boolean[]): number[] {
  return layout.map((_, i) =>
    neighbors(w, h, i).reduce((n, j) => n + (layout[j] ? 1 : 0), 0),
  );
}

/**
 * Can the layout be cleared from `first` by logic alone? Uses the two
 * single-clue rules plus the subset rule between pairs of clues.
 */
export function solvableWithoutGuessing(
  w: number,
  h: number,
  layout: boolean[],
  first: number,
): boolean {
  const n = w * h;
  const adj = adjacency(w, h, layout);
  const open = new Uint8Array(n);
  const flag = new Uint8Array(n);
  const nb = Array.from({ length: n }, (_, i) => neighbors(w, h, i));

  const openCell = (start: number) => {
    const stack = [start];
    while (stack.length) {
      const i = stack.pop()!;
      if (open[i] || layout[i]) continue;
      open[i] = 1;
      if (adj[i] === 0) for (const j of nb[i]!) if (!open[j]) stack.push(j);
    }
  };
  openCell(first);

  let progress = true;
  while (progress) {
    progress = false;
    // Clues: unknown neighbours and how many mines are still among them.
    const clues: Array<{ cells: number[]; mines: number }> = [];
    for (let i = 0; i < n; i += 1) {
      if (!open[i] || adj[i] === 0) continue;
      const unknown: number[] = [];
      let flagged = 0;
      for (const j of nb[i]!) {
        if (flag[j]) flagged += 1;
        else if (!open[j]) unknown.push(j);
      }
      if (unknown.length === 0) continue;
      const left = adj[i]! - flagged;
      if (left === 0) {
        for (const j of unknown) openCell(j);
        progress = true;
      } else if (left === unknown.length) {
        for (const j of unknown) flag[j] = 1;
        progress = true;
      } else {
        clues.push({ cells: unknown, mines: left });
      }
    }
    if (progress) continue;
    // Subset rule: if A ⊂ B, then B∖A holds (minesB − minesA) mines.
    outer: for (const a of clues) {
      const setA = new Set(a.cells);
      for (const b of clues) {
        if (a === b || b.cells.length <= a.cells.length) continue;
        let inside = 0;
        for (const c of b.cells) if (setA.has(c)) inside += 1;
        if (inside !== a.cells.length) continue;
        const rest = b.cells.filter((c) => !setA.has(c));
        const mines = b.mines - a.mines;
        if (mines === 0) {
          for (const j of rest) openCell(j);
          progress = true;
          break outer;
        }
        if (mines === rest.length) {
          for (const j of rest) flag[j] = 1;
          progress = true;
          break outer;
        }
      }
    }
  }
  for (let i = 0; i < n; i += 1) if (!layout[i] && !open[i]) return false;
  return true;
}

const NO_GUESS_ATTEMPTS = 400;

/** Layout for the first reveal; in no-guess mode retries seeds until solvable. */
export function generateLayout(board: Board, first: number): { layout: boolean[]; seed: number } {
  let seed = board.seed;
  let layout = layMines(board.w, board.h, board.mines, seed, first);
  if (!board.noGuess) return { layout, seed };
  for (let attempt = 0; attempt < NO_GUESS_ATTEMPTS; attempt += 1) {
    if (solvableWithoutGuessing(board.w, board.h, layout, first)) return { layout, seed };
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    layout = layMines(board.w, board.h, board.mines, seed, first);
  }
  return { layout, seed };
}

function withLayout(board: Board, layout: boolean[], seed: number): Board {
  const adj = adjacency(board.w, board.h, layout);
  return {
    ...board,
    seed,
    state: "playing",
    cells: board.cells.map((c, i) => ({ ...c, mine: layout[i]!, adj: adj[i]! })),
  };
}

function settle(board: Board): Board {
  if (board.state !== "playing") return board;
  const cleared = board.cells.every((c) => c.mine || c.open);
  if (!cleared) return board;
  // Winning plants the remaining flags for you.
  return {
    ...board,
    state: "won",
    cells: board.cells.map((c) => (c.mine ? { ...c, flag: true } : c)),
  };
}

function openFrom(board: Board, starts: number[]): Board {
  const cells = board.cells.map((c) => ({ ...c }));
  let hit: number | null = null;
  const stack = [...starts];
  while (stack.length) {
    const i = stack.pop()!;
    const c = cells[i]!;
    if (c.open || c.flag) continue;
    c.open = true;
    if (c.mine) {
      hit = hit ?? i;
      continue;
    }
    if (c.adj === 0) for (const j of neighbors(board.w, board.h, i)) stack.push(j);
  }
  if (hit != null) {
    for (const c of cells) if (c.mine) c.open = true;
    return { ...board, cells, state: "lost", hit };
  }
  return settle({ ...board, cells });
}

/** Reveal a cell. The first reveal lays the mines and is always safe. */
export function reveal(board: Board, idx: number): Board {
  if (board.state === "won" || board.state === "lost") return board;
  let b = board;
  if (b.state === "ready") {
    const { layout, seed } = generateLayout(b, idx);
    b = withLayout(b, layout, seed);
  }
  const cell = b.cells[idx];
  if (!cell || cell.open || cell.flag) return b;
  return openFrom(b, [idx]);
}

export function toggleFlag(board: Board, idx: number): Board {
  if (board.state === "won" || board.state === "lost") return board;
  const cell = board.cells[idx];
  if (!cell || cell.open) return board;
  const cells = board.cells.slice();
  cells[idx] = { ...cell, flag: !cell.flag };
  return { ...board, cells };
}

/** On an open number whose flags match it, open the other neighbours. */
export function chord(board: Board, idx: number): Board {
  if (board.state !== "playing") return board;
  const cell = board.cells[idx];
  if (!cell || !cell.open || cell.adj === 0) return board;
  const around = neighbors(board.w, board.h, idx);
  const flags = around.filter((j) => board.cells[j]!.flag).length;
  if (flags !== cell.adj) return board;
  return openFrom(board, around);
}

export function flagsLeft(board: Board): number {
  return board.mines - board.cells.filter((c) => c.flag).length;
}
