/** Inkdelve (#179): grid helpers shared by the generator and the engine. Pure. */

export const W = 13;
export const H = 13;
export const CELLS = W * H;

export type Tile =
  | "wall"
  | "floor"
  | "water"
  | "grass"
  | "pit"
  | "brazier"
  | "crumble"
  | "exit"
  | "shop"
  | "shrine";

/** up, right, down, left */
export const DIRS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

export const xOf = (pos: number): number => pos % W;
export const yOf = (pos: number): number => Math.floor(pos / W);
export const at = (x: number, y: number): number => y * W + x;
export const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H;

/** Neighbour in a direction, or -1 off the grid. */
export function step(pos: number, dir: number): number {
  const x = xOf(pos) + DIRS[dir]![0];
  const y = yOf(pos) + DIRS[dir]![1];
  return inside(x, y) ? at(x, y) : -1;
}

export function manhattan(a: number, b: number): number {
  return Math.abs(xOf(a) - xOf(b)) + Math.abs(yOf(a) - yOf(b));
}

export function chebyshev(a: number, b: number): number {
  return Math.max(Math.abs(xOf(a) - xOf(b)), Math.abs(yOf(a) - yOf(b)));
}

/** Can something stand here? Pits and braziers are obstacles, like walls. */
export function walkable(tile: Tile | undefined): boolean {
  return tile != null && tile !== "wall" && tile !== "pit" && tile !== "brazier";
}

/** Seeded generator kept as one number on its owner, so it can be saved. */
export type HasRng = { rng: number };
export function rand(o: HasRng): number {
  o.rng = (o.rng + 0x6d2b79f5) >>> 0;
  let t = o.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randInt = (o: HasRng, n: number): number => Math.floor(rand(o) * n);
export function pick<T>(o: HasRng, list: readonly T[]): T {
  return list[randInt(o, list.length)]!;
}
export function shuffle<T>(o: HasRng, list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = randInt(o, i + 1);
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}

/**
 * Steps from `from` to every cell over walkable tiles (-1 = unreachable).
 * `blocked` cells cannot be entered (the start may be one of them).
 */
export function distances(tiles: readonly Tile[], from: number, blocked?: ReadonlySet<number>): Int16Array {
  const dist = new Int16Array(CELLS).fill(-1);
  dist[from] = 0;
  const queue = [from];
  for (let q = 0; q < queue.length; q += 1) {
    const cur = queue[q]!;
    for (let d = 0; d < 4; d += 1) {
      const n = step(cur, d);
      if (n < 0 || dist[n] !== -1 || !walkable(tiles[n]) || blocked?.has(n)) continue;
      dist[n] = dist[cur]! + 1;
      queue.push(n);
    }
  }
  return dist;
}

/** Cells strictly between two cells on a straight line (Bresenham). */
export function lineBetween(a: number, b: number): number[] {
  let x = xOf(a);
  let y = yOf(a);
  const x1 = xOf(b);
  const y1 = yOf(b);
  const dx = Math.abs(x1 - x);
  const dy = Math.abs(y1 - y);
  const sx = x < x1 ? 1 : -1;
  const sy = y < y1 ? 1 : -1;
  let err = dx - dy;
  const out: number[] = [];
  while (x !== x1 || y !== y1) {
    const e2 = err * 2;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
    if (x !== x1 || y !== y1) out.push(at(x, y));
  }
  return out;
}

/** Walls and tall grass block sight (the cell itself can still be seen). */
export function opaque(tile: Tile | undefined): boolean {
  return tile == null || tile === "wall" || tile === "grass";
}

export function sees(tiles: readonly Tile[], a: number, b: number): boolean {
  for (const c of lineBetween(a, b)) if (opaque(tiles[c])) return false;
  return true;
}
