/** Inkstrike (#180): field geometry and the seeded generator. Pure. */

export const WORLD_W = 480;
export const WORLD_H = 640;
export const DT = 1 / 120;
export const BALL_R = 7;
export const COLS = 10;
export const MAX_ROWS = 11;
export const BRICK_W = 44;
export const BRICK_H = 20;
export const GAP = 4;
export const LEFT = (WORLD_W - (COLS * BRICK_W + (COLS - 1) * GAP)) / 2;
export const TOP = 50;
export const START_X = WORLD_W / 2;
export const START_Y = 560;

export const cellX = (col: number): number => LEFT + col * (BRICK_W + GAP);
export const cellY = (row: number): number => TOP + row * (BRICK_H + GAP);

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
