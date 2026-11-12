/**
 * Inkstrike (#180): room generator. A brick formation is drawn for the left
 * half of the grid and mirrored, so every room is symmetric on the vertical
 * axis; some are mirrored top-to-bottom as well. Kinds are chosen within a
 * difficulty budget that rises every room. Every fifth room is a boss.
 */
import { BOSSES, BOSS_EVERY, BRICKS, ROOM_KINDS, roomBudget, type BossKind, type BrickKind } from "./content";
import { COLS, MAX_ROWS, WORLD_W, pick, rand, randInt, type HasRng } from "./field";

export type BrickSpec = { kind: BrickKind; col: number; row: number; boss?: BossKind; w?: number; h?: number };
export type BumperSpec = { x: number; y: number; r: number };
export type Room = { bricks: BrickSpec[]; bumpers: BumperSpec[]; boss: BossKind | null; mirroredRows: boolean };

const HALF = COLS / 2;

type Shape = (col: number, row: number, rows: number, o: HasRng) => boolean;
/** Formations for the left half (col 0 = outer edge, 4 = next to the axis). */
const SHAPES: Shape[] = [
  // Full courses.
  (_c, r) => r % 2 === 0 || r < 2,
  // Checkerboard.
  (c, r) => (c + r) % 2 === 0,
  // A wedge widening towards the axis.
  (c, r, rows) => c >= HALF - 1 - Math.floor((r * HALF) / Math.max(1, rows - 1)),
  // Pillars.
  (c) => c % 2 === 0,
  // A frame with a core.
  (c, r, rows) => r === 0 || r === rows - 1 || c === 0 || (c === HALF - 1 && r > 1 && r < rows - 2),
  // Scattered clumps.
  (_c, _r, _rows, o) => rand(o) < 0.62,
  // Diagonal bands.
  (c, r) => (c + r) % 3 !== 0,
];

export function bossOf(room: number): BossKind | null {
  if (room % BOSS_EVERY !== 0) return null;
  return BOSSES[(room / BOSS_EVERY - 1) % BOSSES.length]!;
}

export const costOf = (room: Room): number => room.bricks.reduce((n, b) => n + BRICKS[b.kind].cost, 0);

function bossRoom(room: number, boss: BossKind): Room {
  const bricks: BrickSpec[] = [{ kind: "boss", boss, col: 3, row: 2, w: 4, h: boss === "storm" ? 3 : 2 }];
  // A mirrored escort; it grows with depth.
  const escort = Math.min(8, 2 + Math.floor(room / 5));
  const spots: [number, number][] = [
    [0, 0], [1, 0], [0, 1], [2, 0], [1, 1], [0, 2], [2, 1], [1, 2],
  ];
  for (const [c, r] of spots.slice(0, escort)) {
    const kind: BrickKind = boss === "bastion" && r === 0 && c < 2 ? "armored" : "plain";
    bricks.push({ kind, col: c, row: r }, { kind, col: COLS - 1 - c, row: r });
  }
  return { bricks, bumpers: [], boss, mirroredRows: false };
}

export function generateRoom(o: HasRng, room: number): Room {
  const boss = bossOf(room);
  if (boss) return bossRoom(room, boss);

  const rows = Math.min(MAX_ROWS, 3 + Math.floor(room / 2) + randInt(o, 2));
  const mirroredRows = rows >= 4 && rand(o) < 0.3;
  const shape = pick(o, SHAPES);
  const second = rand(o) < 0.35 ? pick(o, SHAPES) : null;
  // Left-half mask.
  const mask: boolean[][] = [];
  for (let r = 0; r < rows; r += 1) {
    const src = mirroredRows && r >= Math.ceil(rows / 2) ? rows - 1 - r : r;
    if (src !== r) {
      mask.push([...mask[src]!]);
      continue;
    }
    const line: boolean[] = [];
    for (let c = 0; c < HALF; c += 1) line.push(shape(c, r, rows, o) || (second != null && r >= rows / 2 && second(c, r, rows, o)));
    mask.push(line);
  }
  let cells: [number, number][] = [];
  mask.forEach((line, r) => line.forEach((on, c) => on && cells.push([c, r])));
  if (cells.length < 4) cells = [[1, 0], [2, 0], [3, 0], [4, 0], [2, 1], [3, 1]];

  // Kinds: specials become more common with depth, each within its limit.
  const pool = ROOM_KINDS.filter((k) => k !== "plain" && k !== "mover" && BRICKS[k].from <= room);
  const special = Math.min(0.6, 0.08 + 0.04 * room);
  const used = new Map<BrickKind, number>();
  const half = new Map<string, BrickKind>();
  const kindAt = (c: number, r: number): BrickKind => {
    // In doubly mirrored rooms the lower half repeats the upper half's kinds.
    const src = mirroredRows && r >= Math.ceil(rows / 2) ? rows - 1 - r : r;
    const key = `${c}:${src}`;
    let kind = half.get(key);
    if (!kind) {
      kind = "plain";
      if (pool.length > 0 && rand(o) < special) {
        const k = pick(o, pool);
        const limit = BRICKS[k].maxPairs;
        if (limit === 0 || (used.get(k) ?? 0) < limit) {
          kind = k;
          used.set(k, (used.get(k) ?? 0) + 1);
        }
      }
      half.set(key, kind);
    }
    return kind;
  };

  let bricks: BrickSpec[] = [];
  for (const [c, r] of cells) {
    const kind = kindAt(c, r);
    bricks.push({ kind, col: c, row: r }, { kind, col: COLS - 1 - c, row: r });
  }

  // A patrol of movers gets its own empty row under the formation.
  if (room >= BRICKS.mover.from && rows < MAX_ROWS && rand(o) < 0.5) {
    bricks.push({ kind: "mover", col: 1, row: rows }, { kind: "mover", col: COLS - 2, row: rows });
  }

  // Stay within the budget: first calm the specials down, then thin out
  // (always in mirrored pairs, so the symmetry survives).
  const budget = roomBudget(room);
  const pairs = () => {
    const seen = new Map<string, BrickSpec[]>();
    for (const b of bricks) {
      const key = `${Math.min(b.col, COLS - 1 - b.col)}:${b.row}`;
      seen.set(key, [...(seen.get(key) ?? []), b]);
    }
    return [...seen.values()];
  };
  const total = () => bricks.reduce((n, b) => n + BRICKS[b.kind].cost, 0);
  for (let guard = 0; guard < 200 && total() > budget; guard += 1) {
    const all = pairs();
    const costly = all.filter((p) => BRICKS[p[0]!.kind].cost > 1 && p[0]!.kind !== "mover");
    if (costly.length > 0) {
      for (const b of pick(o, costly)) b.kind = "plain";
    } else if (all.length > 2) {
      const drop = pick(o, all);
      bricks = bricks.filter((b) => !drop.includes(b));
    } else break;
  }

  // Ultra-bouncers in the open lower field, mirrored.
  const bumpers: BumperSpec[] = [];
  if (room >= 3) {
    const n = rand(o) < 0.55 ? 1 + (room >= 9 && rand(o) < 0.4 ? 1 : 0) : 0;
    for (let i = 0; i < n; i += 1) {
      const x = 60 + randInt(o, 130);
      const y = 380 + randInt(o, 90);
      bumpers.push({ x, y, r: 13 }, { x: WORLD_W - x, y, r: 13 });
    }
  }
  return { bricks, bumpers, boss: null, mirroredRows };
}
