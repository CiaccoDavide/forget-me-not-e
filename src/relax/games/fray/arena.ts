/** Inkfray (#181): arena geometry, the seeded generator and small maths. Pure. */

export const WORLD_W = 640;
export const WORLD_H = 400;
export const DT = 1 / 60;
export const HERO_R = 8;
/** The hero and enemies stay this far inside the arena edge. */
export const WALL = 6;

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

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Smallest signed difference between two angles, in (-π, π]. */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}
