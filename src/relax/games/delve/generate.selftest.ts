/**
 * Run: npx --yes vite-node src/relax/games/delve/generate.selftest.ts
 * Inkdelve (#179): every generated floor is playable and within budget.
 */
import { BOSS_AT, ENEMIES, floorBudget } from "./content";
import { generateFloor, themeOf } from "./generate";
import { CELLS, distances, manhattan, step, walkable, type Tile } from "./grid";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

let floors = 0;
const seenKinds = new Set<string>();
const seenTiles = new Set<Tile>();
for (let seed = 1; seed <= 70; seed += 1) {
  for (let depth = 1; depth <= 8; depth += 1) {
    const where = `seed ${seed} depth ${depth}`;
    const floor = generateFloor({ rng: seed * 2654435761 + depth }, depth);
    floors += 1;
    assert(floor.tiles.length === CELLS, `${where}: full grid`);
    floor.tiles.forEach((t) => seenTiles.add(t));
    assert(walkable(floor.tiles[floor.entrance]), `${where}: entrance can be stood on`);
    assert(floor.tiles[floor.exit] === "exit", `${where}: exit tile`);

    // Worst case for getting around: every crumbling tile has fallen and
    // the chests are still closed.
    const worst = floor.tiles.map((t) => (t === "crumble" ? "pit" : t));
    const chestCells = new Set(floor.chests.map((c) => c.pos));
    const dist = distances(worst, floor.entrance, chestCells);
    assert(dist[floor.exit]! > 0, `${where}: exit reachable`);
    for (let i = 0; i < CELLS; i += 1) {
      if (walkable(worst[i]) && !chestCells.has(i)) assert(dist[i]! >= 0, `${where}: cell ${i} reachable`);
    }
    for (const chest of floor.chests) {
      assert(floor.tiles[chest.pos] === "floor", `${where}: chest on plain floor`);
      const reachable = [0, 1, 2, 3].some((d) => {
        const n = step(chest.pos, d);
        return n >= 0 && dist[n]! >= 0;
      });
      assert(reachable, `${where}: chest can be reached`);
      assert(!chest.mimic || depth >= ENEMIES.mimic.minDepth, `${where}: no mimic this early`);
    }

    const taken = new Set<number>();
    for (const s of floor.spawns) {
      seenKinds.add(s.kind);
      assert(walkable(floor.tiles[s.pos]) && !chestCells.has(s.pos) && !taken.has(s.pos), `${where}: enemy on a free cell`);
      assert(s.pos !== floor.entrance && manhattan(s.pos, floor.entrance) > 1, `${where}: no enemy next to the entrance`);
      taken.add(s.pos);
    }

    const boss = BOSS_AT[depth];
    if (boss) {
      assert(floor.boss === boss && floor.spawns.length === 1 && floor.spawns[0]!.kind === boss, `${where}: boss floor holds its boss`);
      assert(manhattan(floor.spawns[0]!.pos, floor.entrance) >= 5, `${where}: boss starts away from you`);
    } else {
      assert(floor.boss == null, `${where}: no boss`);
      const cost = floor.spawns.reduce((n, s) => n + ENEMIES[s.kind].cost, 0);
      assert(cost <= floorBudget(depth), `${where}: budget ${cost} > ${floorBudget(depth)}`);
      assert(cost >= Math.min(3, floorBudget(depth)), `${where}: floor is not empty (${cost})`);
      for (const s of floor.spawns) {
        assert(ENEMIES[s.kind].minDepth <= depth && !ENEMIES[s.kind].boss, `${where}: ${s.kind} allowed here`);
        assert(distances(floor.tiles, floor.entrance)[s.pos]! >= 5, `${where}: enemies start at a distance`);
        assert(s.elite == null || depth >= 5, `${where}: elites only later`);
      }
      const feature = floor.tiles.filter((t) => t === "shop" || t === "shrine").length;
      assert(feature <= 1, `${where}: at most one shop or shrine`);
    }

    // Same seed, same floor.
    const again = generateFloor({ rng: seed * 2654435761 + depth }, depth);
    assert(JSON.stringify(again) === JSON.stringify(floor), `${where}: deterministic`);
  }
}
assert(floors >= 500, "at least 500 floors checked");
for (const kind of Object.keys(ENEMIES)) {
  if (kind !== "mimic") assert(seenKinds.has(kind), `${kind} appears somewhere`);
}
for (const tile of ["water", "grass", "pit", "brazier", "crumble", "shop", "shrine"] as Tile[]) {
  assert(seenTiles.has(tile), `${tile} appears somewhere`);
}
assert(themeOf(1) !== themeOf(3) && themeOf(3) !== themeOf(5) && themeOf(5) !== themeOf(7), "theme changes every two floors");
assert(floorBudget(8) > floorBudget(1), "later floors are harder");

console.log(`delve generate selftest ok (${floors} floors)`);
