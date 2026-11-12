/**
 * Inkdelve (#179): floor generator. Rooms joined by corridors with a couple
 * of loops, then terrain, enemies within a difficulty budget, chests and a
 * shop or shrine. Boss floors are an arena.
 *
 * Guarantees (checked here, proven again by the selftest): every walkable
 * cell is reachable from the entrance — so the exit and all loot are —
 * even if every crumbling tile gives way and with chests in place; no
 * enemy starts near the entrance; the budget is respected.
 */
import { BOSS_AT, BUDGET_KINDS, ENEMIES, floorBudget, type EnemyKind } from "./content";
import {
  CELLS,
  H,
  W,
  at,
  distances,
  manhattan,
  pick,
  rand,
  randInt,
  shuffle,
  step,
  walkable,
  xOf,
  yOf,
  type HasRng,
  type Tile,
} from "./grid";

export type Elite = "tough" | "fast" | "burning";
export type Spawn = { kind: EnemyKind; pos: number; elite: Elite | null };
export type Floor = {
  tiles: Tile[];
  entrance: number;
  exit: number;
  spawns: Spawn[];
  /** Chest cells; a mimic may be hiding in one. */
  chests: { pos: number; mimic: boolean }[];
  boss: EnemyKind | null;
};

type Room = { x: number; y: number; w: number; h: number };
const MIN_ENEMY_DISTANCE = 5;

/** Terrain flavour changes every two floors. */
export function themeOf(depth: number): "cellar" | "cistern" | "foundry" | "abyss" {
  return depth <= 2 ? "cellar" : depth <= 4 ? "cistern" : depth <= 6 ? "foundry" : "abyss";
}

const DECOR: Record<ReturnType<typeof themeOf>, [Tile, number][]> = {
  cellar: [["grass", 9], ["water", 3], ["brazier", 1]],
  cistern: [["water", 10], ["grass", 4], ["pit", 2]],
  foundry: [["brazier", 4], ["crumble", 5], ["water", 3]],
  abyss: [["pit", 5], ["crumble", 7], ["grass", 4]],
};

/** True when every walkable cell can be reached with `extra` cells blocked. */
function connected(tiles: readonly Tile[], from: number, extra?: ReadonlySet<number>): boolean {
  // Crumbling floor may turn into a pit, so plan as if it already had.
  const solid = tiles.map((t) => (t === "crumble" ? "pit" : t));
  if (!walkable(solid[from])) return false;
  const dist = distances(solid, from, extra);
  for (let i = 0; i < CELLS; i += 1) {
    if (walkable(solid[i]) && !extra?.has(i) && dist[i] === -1) return false;
  }
  return true;
}

function carveRooms(o: HasRng, tiles: Tile[]): Room[] {
  const rooms: Room[] = [];
  for (let attempt = 0; attempt < 60 && rooms.length < 6; attempt += 1) {
    const w = 3 + randInt(o, 3);
    const h = 3 + randInt(o, 3);
    const x = 1 + randInt(o, W - 1 - w);
    const y = 1 + randInt(o, H - 1 - h);
    const clash = rooms.some((r) => x < r.x + r.w + 1 && x + w + 1 > r.x && y < r.y + r.h + 1 && y + h + 1 > r.y);
    if (clash) continue;
    rooms.push({ x, y, w, h });
  }
  for (const r of rooms) {
    for (let yy = r.y; yy < r.y + r.h; yy += 1) for (let xx = r.x; xx < r.x + r.w; xx += 1) tiles[at(xx, yy)] = "floor";
  }
  return rooms;
}

const centre = (r: Room): number => at(r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2));

function corridor(o: HasRng, tiles: Tile[], a: number, b: number): void {
  let x = xOf(a);
  let y = yOf(a);
  const tx = xOf(b);
  const ty = yOf(b);
  const horizontalFirst = rand(o) < 0.5;
  const walkX = () => {
    while (x !== tx) {
      x += x < tx ? 1 : -1;
      if (tiles[at(x, y)] === "wall") tiles[at(x, y)] = "floor";
    }
  };
  const walkY = () => {
    while (y !== ty) {
      y += y < ty ? 1 : -1;
      if (tiles[at(x, y)] === "wall") tiles[at(x, y)] = "floor";
    }
  };
  if (horizontalFirst) {
    walkX();
    walkY();
  } else {
    walkY();
    walkX();
  }
}

function bossFloor(o: HasRng, boss: EnemyKind): Floor {
  const tiles: Tile[] = Array<Tile>(CELLS).fill("wall");
  for (let y = 1; y < H - 1; y += 1) for (let x = 1; x < W - 1; x += 1) tiles[at(x, y)] = "floor";
  const entrance = at(6, H - 2);
  const exit = at(6, 1);
  // Mirrored pillars and pools give the fight some cover.
  const feature: Tile = boss === "tide" ? "water" : "brazier";
  for (let i = 0; i < 5; i += 1) {
    const x = 2 + randInt(o, 4);
    const y = 3 + randInt(o, 6);
    const tile: Tile = rand(o) < 0.4 ? "wall" : feature;
    for (const xx of [x, W - 1 - x]) {
      const pos = at(xx, y);
      if (manhattan(pos, entrance) < 3 || manhattan(pos, exit) < 3 || pos === at(6, 4)) continue;
      const before = tiles[pos]!;
      tiles[pos] = tile;
      if (!connected(tiles, entrance)) tiles[pos] = before;
    }
  }
  tiles[exit] = "exit";
  return {
    tiles,
    entrance,
    exit,
    spawns: [{ kind: boss, pos: at(6, 4), elite: null }],
    chests: [],
    boss,
  };
}

export function generateFloor(o: HasRng, depth: number): Floor {
  const boss = BOSS_AT[depth];
  if (boss) return bossFloor(o, boss);

  const tiles: Tile[] = Array<Tile>(CELLS).fill("wall");
  let rooms = carveRooms(o, tiles);
  if (rooms.length < 3) {
    // Unlucky packing: fall back to one hall and two side rooms.
    tiles.fill("wall");
    rooms = [
      { x: 1, y: 1, w: 4, h: 4 },
      { x: 7, y: 2, w: 5, h: 4 },
      { x: 3, y: 8, w: 6, h: 4 },
    ];
    for (const r of rooms) {
      for (let yy = r.y; yy < r.y + r.h; yy += 1) for (let xx = r.x; xx < r.x + r.w; xx += 1) tiles[at(xx, yy)] = "floor";
    }
  }
  // A chain through the rooms guarantees one connected floor; extra links add loops.
  rooms.sort((a, b) => a.x + a.y * 0.3 - (b.x + b.y * 0.3));
  for (let i = 1; i < rooms.length; i += 1) corridor(o, tiles, centre(rooms[i - 1]!), centre(rooms[i]!));
  const extra = 1 + randInt(o, 2);
  for (let i = 0; i < extra && rooms.length > 2; i += 1) {
    const a = pick(o, rooms);
    const b = pick(o, rooms);
    if (a !== b) corridor(o, tiles, centre(a), centre(b));
  }

  const entrance = centre(rooms[0]!);
  const fromEntrance = distances(tiles, entrance);
  let exit = entrance;
  for (const r of rooms) {
    const c = centre(r);
    if (fromEntrance[c]! > fromEntrance[exit]!) exit = c;
  }
  tiles[exit] = "exit";

  const roomCells: number[] = [];
  for (const r of rooms) {
    for (let yy = r.y; yy < r.y + r.h; yy += 1) for (let xx = r.x; xx < r.x + r.w; xx += 1) roomCells.push(at(xx, yy));
  }
  const free = (pos: number) => tiles[pos] === "floor" && pos !== entrance && manhattan(pos, entrance) > 1;

  // Terrain: patches grow from a seed cell; anything that would cut the
  // floor in two is put back.
  for (const [tile, count] of DECOR[themeOf(depth)]) {
    let placed = 0;
    for (let attempt = 0; attempt < count * 4 && placed < count; attempt += 1) {
      let pos = pick(o, roomCells);
      const patch = tile === "water" || tile === "grass" ? 2 + randInt(o, 3) : 1;
      for (let k = 0; k < patch && placed < count; k += 1) {
        if (free(pos)) {
          tiles[pos] = tile;
          if (connected(tiles, entrance)) placed += 1;
          else tiles[pos] = "floor";
        }
        const next = step(pos, randInt(o, 4));
        if (next >= 0 && roomCells.includes(next)) pos = next;
      }
    }
  }

  // Shop on floors 2, 5, 7; shrine on 3 and 6.
  const featureTile: Tile | null = [2, 5, 7].includes(depth) ? "shop" : [3, 6].includes(depth) ? "shrine" : null;
  const candidates = shuffle(o, roomCells.filter(free));
  if (featureTile) {
    const spot = candidates.find((p) => fromEntrance[p]! >= 3);
    if (spot != null) tiles[spot] = featureTile;
  }

  // Chests stand on the floor and block the way, so they only go where
  // the floor stays connected around them.
  const chests: Floor["chests"] = [];
  const chestCells = new Set<number>();
  const wanted = 1 + (rand(o) < 0.5 ? 1 : 0);
  for (const pos of candidates) {
    if (chests.length >= wanted) break;
    if (tiles[pos] !== "floor" || fromEntrance[pos]! < 3) continue;
    chestCells.add(pos);
    // Each chest also needs a side it can be opened from, even after the
    // crumbling floor has gone.
    const openable = [...chestCells].every((c) =>
      [0, 1, 2, 3].some((d) => {
        const n = step(c, d);
        return n >= 0 && walkable(tiles[n]) && tiles[n] !== "crumble" && !chestCells.has(n);
      }),
    );
    if (openable && connected(tiles, entrance, chestCells)) {
      chests.push({ pos, mimic: depth >= ENEMIES.mimic.minDepth && rand(o) < 0.25 });
    } else {
      chestCells.delete(pos);
    }
  }

  // Enemies: spend the budget on kinds allowed at this depth.
  const spawns: Spawn[] = [];
  const taken = new Set<number>(chestCells);
  const spots = shuffle(
    o,
    roomCells.filter(
      (p) => walkable(tiles[p]) && tiles[p] !== "exit" && tiles[p] !== "shop" && tiles[p] !== "shrine" && fromEntrance[p]! >= MIN_ENEMY_DISTANCE,
    ),
  );
  const pool = BUDGET_KINDS.filter((k) => ENEMIES[k].minDepth <= depth);
  let budget = floorBudget(depth);
  const place = (kind: EnemyKind): boolean => {
    const pos = spots.find((p) => !taken.has(p));
    if (pos == null) return false;
    taken.add(pos);
    let elite: Elite | null = null;
    if (depth >= 5 && rand(o) < 0.18) {
      elite = kind === "sentry" || kind === "healer" ? "tough" : pick(o, ["tough", "fast", "burning"] as const);
    }
    spawns.push({ kind, pos, elite });
    return true;
  };
  for (let guard = 0; guard < 40 && budget > 0; guard += 1) {
    const affordable = pool.filter((k) => ENEMIES[k].cost <= budget);
    if (affordable.length === 0) break;
    const kind = pick(o, affordable);
    // Swarmers come in small packs.
    const n = kind === "swarmer" ? Math.min(budget, 2 + randInt(o, 2)) : 1;
    let ok = true;
    for (let i = 0; i < n && ok; i += 1) {
      ok = place(kind);
      if (ok) budget -= ENEMIES[kind].cost;
    }
    if (!ok) break;
  }

  return { tiles, entrance, exit, spawns, chests, boss: null };
}
