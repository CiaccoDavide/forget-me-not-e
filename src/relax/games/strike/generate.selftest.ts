/**
 * Run: npx --yes vite-node src/relax/games/strike/generate.selftest.ts
 * Inkstrike (#180): rooms are mirrored, within budget, and deterministic.
 */
import { BOSSES, BRICKS, hpScale, roomBudget, shotDamage, abyssDamage } from "./content";
import { COLS, MAX_ROWS, START_Y, WORLD_W, cellY } from "./field";
import { bossOf, costOf, generateRoom } from "./generate";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

let rooms = 0;
let doubleMirrored = 0;
let withBumpers = 0;
const kinds = new Set<string>();
for (let seed = 1; seed <= 25; seed += 1) {
  for (let n = 1; n <= 24; n += 1) {
    const where = `seed ${seed} room ${n}`;
    const room = generateRoom({ rng: seed * 2654435761 + n }, n);
    rooms += 1;

    // Mirrored on the vertical axis: every brick has its twin.
    const key = (c: number, r: number, k: string) => `${c}:${r}:${k}`;
    const set = new Set(room.bricks.map((b) => key(b.col, b.row, b.kind)));
    const cells = new Set<string>();
    for (const b of room.bricks) {
      kinds.add(b.kind);
      const width = b.w ?? 1;
      const twin = COLS - b.col - width;
      assert(set.has(key(twin, b.row, b.kind)), `${where}: ${b.kind} at ${b.col},${b.row} has no mirror twin`);
      assert(b.col >= 0 && b.col + width <= COLS && b.row >= 0 && b.row + (b.h ?? 1) - 1 <= MAX_ROWS, `${where}: brick inside the grid`);
      for (let c = b.col; c < b.col + width; c += 1) {
        for (let r = b.row; r < b.row + (b.h ?? 1); r += 1) {
          assert(!cells.has(`${c}:${r}`), `${where}: two bricks share cell ${c},${r}`);
          cells.add(`${c}:${r}`);
        }
      }
      assert(cellY(b.row + (b.h ?? 1)) < START_Y - 60, `${where}: bricks stay clear of the ball's start`);
    }
    for (const bump of room.bumpers) {
      assert(room.bumpers.some((o) => o.y === bump.y && Math.abs(o.x - (WORLD_W - bump.x)) < 1e-9), `${where}: bumper has no twin`);
      assert(Math.abs(bump.y - START_Y) > 60 || Math.abs(bump.x - WORLD_W / 2) > 40, `${where}: bumper not on the start`);
    }
    if (room.bumpers.length > 0) withBumpers += 1;

    assert(room.bricks.filter((b) => b.kind !== "wall").length >= 4 || room.boss != null, `${where}: something to break`);

    const boss = bossOf(n);
    if (n % 5 === 0) {
      assert(boss != null && room.boss === boss && room.bricks.filter((b) => b.kind === "boss").length === 1, `${where}: boss room`);
      assert(boss === BOSSES[(n / 5 - 1) % BOSSES.length], `${where}: bosses take turns`);
    } else {
      assert(room.boss == null && !room.bricks.some((b) => b.kind === "boss"), `${where}: no boss`);
      assert(costOf(room) <= roomBudget(n), `${where}: cost ${costOf(room)} over budget ${roomBudget(n)}`);
      for (const b of room.bricks) assert(BRICKS[b.kind].from >= 1 && BRICKS[b.kind].from <= n, `${where}: ${b.kind} not yet allowed`);
      for (const kind of new Set(room.bricks.map((b) => b.kind))) {
        const limit = BRICKS[kind].maxPairs;
        const pairs = room.bricks.filter((b) => b.kind === kind).length / 2;
        if (limit > 0) assert(pairs <= limit * (room.mirroredRows ? 2 : 1), `${where}: too many ${kind} (${pairs} pairs)`);
      }
      if (room.mirroredRows) {
        const maxRow = Math.max(...room.bricks.filter((b) => b.kind !== "mover").map((b) => b.row));
        const rowsOk = room.bricks.every((b) => b.kind === "mover" || room.bricks.some((o) => o.col === b.col && o.row === maxRow - b.row));
        if (rowsOk) doubleMirrored += 1;
      }
    }

    const again = generateRoom({ rng: seed * 2654435761 + n }, n);
    assert(JSON.stringify(again) === JSON.stringify(room), `${where}: deterministic`);
  }
}
assert(rooms >= 500, "at least 500 rooms checked");
assert(doubleMirrored > 5, `some rooms are mirrored on both axes (${doubleMirrored})`);
assert(withBumpers > 20, "ultra-bouncers appear");
for (const kind of Object.keys(BRICKS)) {
  if (BRICKS[kind as keyof typeof BRICKS].from > 0) assert(kinds.has(kind), `${kind} appears somewhere`);
}

// Harder every room, without a cap.
for (let n = 1; n < 200; n += 1) {
  assert(hpScale(n + 1) > hpScale(n) && roomBudget(n + 1) > roomBudget(n), "health and budget rise every room");
  assert(shotDamage(n + 1) >= shotDamage(n) && abyssDamage(n + 1) >= abyssDamage(n), "damage never falls");
}
assert(hpScale(100) > 20 && shotDamage(60) > shotDamage(1), "no ceiling");

console.log(`strike generate selftest ok (${rooms} rooms, ${doubleMirrored} doubly mirrored)`);
