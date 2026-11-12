/**
 * Run: npx --yes vite-node src/relax/games/delve/engine.selftest.ts
 * Inkdelve (#179): movement, weapons, statuses, every enemy rule, bosses,
 * shops / shrines / rewards, items, determinism and balance.
 */
import { botAction, newBotMemory, playOut } from "./bot";
import { KITS, LAST_FLOOR, RELICS, availableKits, milestonesFor, relicPool, type RelicId } from "./content";
import {
  START_HP,
  act,
  attackCells,
  drainFx,
  look,
  newRun,
  scoreOf,
  spawn,
  threats,
  type Enemy,
  type Run,
} from "./engine";
import { CELLS, H, W, at, manhattan, type Tile } from "./grid";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const UP = 0;
const RIGHT = 1;
const DOWN = 2;
const LEFT = 3;
const ALL = relicPool(["floor3", "boss1", "floor6", "win"]);

/** An empty walled hall with the player in the middle and nothing else. */
function scene(relics: RelicId[] = []): Run {
  const run = newRun(1, KITS[0]!, ALL);
  run.tiles = Array.from({ length: CELLS }, (_, i): Tile => {
    const x = i % W;
    const y = Math.floor(i / W);
    return x === 0 || y === 0 || x === W - 1 || y === H - 1 ? "wall" : "floor";
  });
  run.enemies = [];
  run.chests = [];
  run.loot = [];
  run.exit = at(11, 11);
  run.tiles[run.exit] = "exit";
  run.exitOpen = true;
  run.player.pos = at(6, 6);
  run.player.relics = relics;
  run.player.st.shielded = 0;
  run.ambush = 0;
  run.log = [];
  look(run);
  drainFx(run);
  return run;
}
function put(run: Run, kind: Parameters<typeof spawn>[1], x: number, y: number, alert = true): Enemy {
  const e = spawn(run, kind, at(x, y));
  e.alert = alert;
  return e;
}
const go = (run: Run, d: number) => act(run, { t: "move", d });
const wait = (run: Run, n = 1) => {
  for (let i = 0; i < n; i += 1) act(run, { t: "wait" });
};
const hp = (run: Run) => run.player.hp;
// Read through a function so earlier asserts do not narrow later ones.
const hpOf = (x: Enemy): number => x.hp;
const alive = (run: Run, e: Enemy) => run.enemies.includes(e);
const hold = (e: Enemy) => {
  e.st.stunned = 99;
  return e;
};
const phase = (run: Run): string => run.phase;

// ---- a new run
let r = newRun(42, KITS[0]!, ALL);
assert(r.depth === 1 && r.phase === "play" && r.player.hp === START_HP && r.player.weapon === "sword", "run starts on floor 1 with the kit");
assert(r.visible[r.player.pos] && r.seen.some(Boolean) && r.seen.some((s) => !s), "fog of war: some seen, some not");
assert(r.enemies.every((e) => !e.alert), "enemies start unaware");

// ---- moving, walls, bump attack
r = scene();
r.player.pos = at(1, 1);
const t0 = r.turn;
assert(!go(r, LEFT) && r.turn === t0 && r.player.facing === LEFT, "a wall costs no turn but turns you");
assert(go(r, RIGHT) && r.player.pos === at(2, 1) && r.turn === t0 + 1, "a step takes a turn");
r = scene();
let e = put(r, "husk", 7, 6);
assert(go(r, RIGHT) && !alive(r, e) && r.player.pos === at(6, 6), "moving into an enemy attacks it (sword kills a husk)");
assert(r.player.kills === 1 && r.player.gold === 2, "kills are counted and pay gold");
assert(drainFx(r).some((f) => f.type === "die") && drainFx(r).length === 0, "effects are emitted and drained once");

// ---- noticing takes a turn; unaware enemies stand still
r = scene();
e = put(r, "husk", 9, 6, false);
wait(r);
assert(e.alert && e.pos === at(9, 6), "noticing you costs the enemy its turn");
wait(r);
assert(e.pos === at(8, 6), "then it comes closer");
r = scene();
r.tiles[at(8, 6)] = "grass";
e = put(r, "husk", 10, 6, false);
wait(r, 3);
assert(!e.alert && e.pos === at(10, 6), "tall grass blocks sight");

// ---- weapons
r = scene();
r.player.weapon = "dagger";
e = hold(put(r, "husk", 7, 6));
e.hp = e.maxHp = 9;
go(r, RIGHT);
assert(hpOf(e) === 7, "dagger: 2 against an alert enemy");
e.alert = false;
go(r, RIGHT);
assert(hpOf(e) === 3, "dagger: strikes twice when the enemy has not noticed you");

r = scene();
r.player.weapon = "spear";
let a = hold(put(r, "husk", 7, 6));
let b = hold(put(r, "husk", 8, 6));
a.hp = b.hp = 9;
go(r, RIGHT);
assert(hpOf(a) === 7 && hpOf(b) === 7, "spear: two cells in a line");
r.enemies = [b];
go(r, RIGHT);
assert(hpOf(b) === 5 && r.player.pos === at(6, 6), "spear: reaches the second cell without stepping in");
assert(attackCells(r, RIGHT).join() === [at(7, 6), at(8, 6)].join(), "spear pattern");

r = scene();
r.player.weapon = "axe";
const trio = [put(r, "husk", 7, 6), put(r, "husk", 7, 5), put(r, "husk", 7, 7)].map(hold);
trio.forEach((x) => (x.hp = 9));
go(r, RIGHT);
assert(trio.every((x) => hpOf(x) === 7), "axe: the three cells in front");

r = scene();
r.player.weapon = "bow";
e = hold(put(r, "husk", 10, 6));
e.hp = 9;
go(r, RIGHT);
assert(hpOf(e) === 7 && r.player.pos === at(6, 6) && !r.player.loaded, "bow: shoots the first enemy in line");
go(r, RIGHT);
assert(hpOf(e) === 7 && r.player.pos === at(7, 6) && r.player.loaded, "bow: needs another action to reload");
go(r, RIGHT);
assert(hpOf(e) === 5 && r.player.pos === at(7, 6), "bow: shoots again once reloaded");

r = scene();
r.player.weapon = "hammer";
e = hold(put(r, "husk", 7, 6));
e.hp = 9;
go(r, RIGHT);
assert(hpOf(e) === 7 && e.pos === at(8, 6), "hammer: pushes the target back");
r = scene();
r.player.weapon = "hammer";
r.player.pos = at(10, 6);
e = put(r, "husk", 11, 6);
e.hp = 9;
go(r, RIGHT);
assert(hpOf(e) === 5 && e.pos === at(11, 6) && hp(r) === START_HP, "hammer: a wall behind hurts and stuns (no hit back)");
r = scene();
r.player.weapon = "hammer";
r.tiles[at(8, 6)] = "pit";
e = put(r, "husk", 7, 6);
e.hp = 9;
go(r, RIGHT);
assert(!alive(r, e), "hammer: a pit behind swallows the enemy");

// ---- status effects
r = scene();
r.player.items = ["fire", null];
a = hold(put(r, "husk", 7, 6));
b = hold(put(r, "husk", 6, 7));
a.hp = b.hp = 9;
r.tiles[b.pos] = "water";
act(r, { t: "use", slot: 0 });
assert(a.st.burning > 0 && b.st.burning === 0, "fire flask burns nearby enemies, but not one standing in water");
const afterFlask = a.hp;
wait(r, 2);
assert(hpOf(a) === afterFlask - 2 && hpOf(b) === 9, "burning deals 1 each turn");

r = scene();
e = put(r, "husk", 12 - 1, 6);
e.st.chilled = 99;
wait(r, 4);
assert(e.pos === at(9, 6), "chilled: acts every other turn");
r = scene();
e = put(r, "husk", 9, 6);
e.st.stunned = 2;
wait(r, 2);
assert(e.pos === at(9, 6), "stunned: no action");
wait(r);
assert(e.pos === at(8, 6), "…until it wears off");
r = scene();
e = hold(put(r, "husk", 7, 6));
e.hp = 9;
e.st.shielded = 1;
go(r, RIGHT);
assert(hpOf(e) === 9 && e.st.shielded === 0, "shielded: the next hit is blocked");
go(r, RIGHT);
assert(hpOf(e) === 6, "…and only that one");

// ---- enemies, one rule each
r = scene();
put(r, "husk", 7, 6);
wait(r);
assert(hp(r) === START_HP - 1, "husk: hits when adjacent");

r = scene();
e = put(r, "swarmer", 9, 6);
wait(r);
assert(e.pos === at(7, 6) && hp(r) === START_HP, "swarmer: two steps in a turn");
wait(r);
assert(hp(r) === START_HP - 2 && r.player.st.poisoned === 0, "swarmer: its bite poisons (1 + 1)");

r = scene();
r.player.weapon = "dagger";
put(r, "slime", 7, 6);
go(r, RIGHT);
const slimes = r.enemies.filter((x) => x.kind === "slime");
assert(slimes.length === 2 && slimes.every((x) => hpOf(x) === 1 && x.small), "slime: splits in two when it survives a hit");
slimes.forEach(hold);
go(r, RIGHT);
assert(r.enemies.filter((x) => x.kind === "slime").length === 1, "…and the halves do not split again");

r = scene();
e = put(r, "archer", 10, 6);
wait(r);
assert(hp(r) === START_HP - 1 && e.pos === at(10, 6), "archer: shoots along a clear line");
r = scene();
e = put(r, "archer", 7, 6);
wait(r);
assert(manhattan(e.pos, r.player.pos) === 2 && hp(r) === START_HP, "archer: backs off instead of fighting up close");

r = scene();
e = put(r, "charger", 11, 6);
wait(r);
assert(e.plan?.kind === "charge" && e.pos === at(11, 6) && hp(r) === START_HP, "charger: winds up first");
assert(threats(r).get(r.player.pos) === 1 && threats(r).get(at(8, 6)) === 1, "…and the whole lane is marked");
const dodge = JSON.parse(JSON.stringify(r)) as Run;
go(dodge, UP);
assert(dodge.player.hp === START_HP && dodge.enemies[0]!.pos === at(4, 6), "charger: step aside and it thunders past");
wait(r);
assert(hp(r) === START_HP - 2 && e.pos === at(7, 6), "charger: stay and it hits, stopping in front of you");

r = scene();
e = put(r, "bomber", 8, 6);
b = hold(put(r, "husk", 9, 6));
wait(r);
assert(e.plan?.kind === "blast" && e.plan.in === 2 && threats(r).get(at(7, 6)) === 2, "bomber: lights a fuse, two turns' warning");
wait(r, 2);
assert(!alive(r, e) && !alive(r, b) && hp(r) === START_HP, "bomber: the blast hits everything next to it, friends included");
r = scene();
e = put(r, "bomber", 8, 6);
wait(r);
r.player.pos = at(7, 6);
go(r, RIGHT);
assert(!alive(r, e), "bomber: killing it first stops the blast");
wait(r, 3);
assert(hp(r) === START_HP, "…for good");

r = scene();
e = put(r, "shield", 7, 6);
e.facing = LEFT;
e.hp = 9;
hold(e);
e.st.stunned = 0;
r.turn = e.id % 2 === 0 ? 1 : 0; // an off-turn for the slow shieldbearer
go(r, RIGHT);
assert(hpOf(e) === 9, "shieldbearer: blocks from the front");
r.player.pos = at(7, 5);
r.turn = e.id % 2 === 0 ? 1 : 0;
go(r, DOWN);
assert(hpOf(e) === 6, "shieldbearer: open from the side");
r = scene();
e = put(r, "shield", 9, 6);
const start = e.pos;
r.turn = e.id % 2 === 0 ? 1 : 0;
wait(r);
assert(e.pos === start, "shieldbearer: slow, skips every other turn");
wait(r);
assert(e.pos === at(8, 6), "…and moves on the others");

r = scene();
a = put(r, "healer", 10, 10);
b = hold(put(r, "husk", 9, 10));
b.hp = 1;
wait(r);
assert(hpOf(b) === 3 && a.cd > 0, "healer: mends a wounded ally, then rests");

r = scene();
e = put(r, "burrower", 10, 10);
wait(r);
const emerge = e.plan?.cells[0] ?? -1;
assert(e.plan?.kind === "emerge" && manhattan(emerge, r.player.pos) === 1 && threats(r).get(emerge) === 1, "burrower: marks where it will surface, next to you");
wait(r);
assert(e.pos === emerge && hp(r) === START_HP, "burrower: surfaces there");
wait(r);
assert(hp(r) === START_HP - 2, "…and bites next turn");

r = scene();
e = put(r, "sentry", 8, 6);
wait(r);
assert(e.plan?.kind === "volley" && e.plan.cells.includes(r.player.pos) && !e.plan.cells.includes(at(11, 6)), "sentry: wide attack around itself");
wait(r, 2);
assert(hp(r) === START_HP - 2 && e.pos === at(8, 6), "sentry: fires after two turns and never moves");

r = scene();
r.chests = [{ pos: at(7, 6), mimic: true }];
go(r, RIGHT);
e = r.enemies[0]!;
assert(e.kind === "mimic" && r.chests.length === 0 && e.alert && hp(r) === START_HP, "mimic: the chest was alive (and needs a moment)");
r = scene();
r.chests = [{ pos: at(7, 6), mimic: false }];
go(r, RIGHT);
assert(r.chests.length === 0 && r.loot.length === 1 && r.player.gold > 0 && r.player.pos === at(6, 6), "chest: opens when bumped, loot and gold");

// ---- intent
r = scene();
e = put(r, "husk", 8, 6);
assert(threats(r).get(at(7, 6)) === 1 && !threats(r).has(at(6, 6)), "threats: cells next to an alert enemy");
e.st.stunned = 2;
assert(threats(r).size === 0, "threats: stunned enemies threaten nothing");
e.st.stunned = 0;
e.alert = false;
assert(threats(r).size === 0, "threats: nor do unaware ones");

// ---- bosses
r = scene();
r.exitOpen = false;
e = put(r, "tide", 6, 2);
e.cd = 1;
wait(r);
assert(e.plan?.kind === "flood" && e.plan.cells.includes(r.player.pos) && e.plan.in === 1, "tide: marks your row or column");
const rowFlood = e.plan.cells.includes(at(2, 6));
go(r, rowFlood ? DOWN : RIGHT);
assert(hp(r) === START_HP && r.tiles[at(6, 6)] === "water", "tide: step out of the line; the line becomes water");
e.hp = Math.floor(e.maxHp / 2) + 1;
r.player.pos = at(6, 3);
e.st.stunned = 1;
go(r, UP);
assert(e.phase === 2, "tide: second phase at half health");
e.plan = null;
e.cd = 1;
e.st.stunned = 0;
r.player.pos = at(6, 8);
wait(r);
const cross = e.plan as { kind: string; in: number; cells: number[] } | null;
assert(
  cross?.kind === "flood" && cross.in === 2 && cross.cells.includes(at(2, 8)) && cross.cells.includes(at(6, 10)),
  "tide: phase two floods row and column, with two turns to get clear",
);
e.hp = 1;
e.pos = at(6, 2);
r.player.pos = at(6, 3);
e.plan = null;
go(r, UP);
assert(!r.enemies.some((x) => x.kind === "tide") && r.exitOpen, "boss down: the way out opens");

r = scene();
r.exitOpen = false;
e = put(r, "brood", 6, 2);
e.cd = 1;
wait(r);
assert(r.enemies.length === 2 && r.enemies[1]!.kind === "husk", "brood: summons a husk");
e.hp = e.mark - 5;
const was = e.pos;
wait(r);
assert(e.pos !== was && manhattan(e.pos, r.player.pos) >= 5 && e.mark === e.hp, "brood: slips away after a few blows");
e.hp = Math.floor(e.maxHp / 2);
e.phase = 2;
e.cd = 1;
e.mark = e.hp;
wait(r);
assert(e.plan?.kind === "slam" && e.plan.in === 2 && e.plan.cells.includes(r.player.pos), "brood: phase two strikes the ground around you, with two turns to leave");

// ---- rewards, shop, shrine, winning, dying
r = scene();
r.player.pos = at(10, 11);
go(r, RIGHT);
assert(phase(r) === "reward" && r.offer.length === 3 && new Set(r.offer).size === 3, "exit: pick one of three relics");
assert(!act(r, { t: "move", d: UP }), "no moving while choosing");
const chosen = r.offer[0]!;
act(r, { t: "pick", i: 0 });
assert(r.depth === 2 && phase(r) === "play" && r.player.relics.includes(chosen) && !r.pool.includes(chosen), "the relic is yours; a new floor begins");

r = scene();
r.phase = "reward";
r.offer = ["sturdy"];
act(r, { t: "pick", i: 0 });
assert(r.player.maxHp === START_HP + 4, "sturdy: more health at once");
r = scene();
r.player.hp = 5;
r.phase = "reward";
r.offer = ["glass"];
act(r, { t: "pick", i: -1 });
assert(r.player.relics.length === 0 && r.player.hp === 5 + 3 + 2, "skipping a reward heals instead");

r = scene();
r.tiles[at(7, 6)] = "shop";
r.player.gold = 100;
r.player.hp = 4;
r.player.items = [null, null];
go(r, RIGHT);
assert(phase(r) === "shop" && r.shop != null && r.shop.length === 3, "shop: three offers");
const healAt = r.shop.findIndex((o) => o.ware.type === "heal");
assert(act(r, { t: "pick", i: healAt }) && hp(r) === 10 && r.shop[healAt]!.sold, "shop: buy a mend");
assert(!act(r, { t: "pick", i: healAt }), "shop: sold is sold");
assert(act(r, { t: "pick", i: 0 }) && r.player.items[0] != null && r.player.gold < 100, "shop: buy an item");
r.player.gold = 0;
assert(!act(r, { t: "pick", i: 1 }), "shop: no gold, no deal");
assert(act(r, { t: "pick", i: -1 }) && phase(r) === "play", "shop: leave");

r = scene();
r.tiles[at(7, 6)] = "shrine";
go(r, RIGHT);
assert(phase(r) === "shrine" && r.offer.length === 1, "shrine: one relic offered");
act(r, { t: "pick", i: 0 });
assert(r.player.maxHp === START_HP - 3 && r.player.relics.length === 1 && r.tiles[at(7, 6)] === "floor", "shrine: a relic for health, once");

r = scene();
r.depth = LAST_FLOOR;
r.player.pos = at(10, 11);
r.player.kills = 4;
go(r, RIGHT);
assert(phase(r) === "won" && scoreOf(r) === (LAST_FLOOR - 1) * 100 + 20 + 500, "the last exit wins the run");
r = scene();
r.exitOpen = false;
r.player.pos = at(10, 11);
go(r, RIGHT);
assert(phase(r) === "play", "a boss floor's exit stays shut while the boss lives");

r = scene();
r.player.hp = 1;
put(r, "husk", 7, 6);
wait(r);
assert(phase(r) === "dead" && r.cause === "husk" && !act(r, { t: "wait" }), "death ends the run");

// ---- relics
r = scene(["opener"]);
e = hold(put(r, "husk", 7, 6));
e.hp = 20;
go(r, RIGHT);
go(r, RIGHT);
assert(hpOf(e) === 20 - 6 - 3, "opener: the first hit of a floor is doubled");
r = scene(["thorns"]);
e = put(r, "husk", 7, 6);
wait(r);
assert(hpOf(e) === e.maxHp - 1 && hp(r) === START_HP - 1, "thorns: attackers take 1");
r = scene(["patience"]);
r.player.hp = 5;
wait(r);
assert(hp(r) === 6, "patience: waiting heals when nobody sees you");
put(r, "husk", 10, 10);
wait(r);
assert(hp(r) === 6, "…but not with an enemy on your trail");
r = scene(["secondwind"]);
r.player.hp = 1;
put(r, "husk", 7, 6);
wait(r);
assert(phase(r) === "play" && hp(r) === 3, "second wind: survive a killing blow once");
r.player.hp = 1;
wait(r);
assert(phase(r) === "dead", "…only once");
r = scene(["shove"]);
put(r, "husk", 7, 6);
b = hold(put(r, "husk", 8, 6));
b.hp = 9;
go(r, RIGHT);
assert(b.pos === at(9, 6), "shove: a kill pushes its neighbours away");
r = scene(["momentum"]);
r.player.pos = at(2, 6);
e = hold(put(r, "husk", 6, 6));
e.hp = 20;
go(r, RIGHT);
go(r, RIGHT);
go(r, RIGHT);
go(r, RIGHT);
assert(hpOf(e) === 20 - 5, "momentum: three steps, then a harder hit");
go(r, RIGHT);
assert(hpOf(e) === 20 - 5 - 3, "…once");
assert(new Set(RELICS.map((x) => x.id)).size === RELICS.length && RELICS.length >= 25, "25+ distinct relics");

// ---- armour and charms
r = scene();
r.player.armour = "leather";
put(r, "husk", 7, 6);
wait(r);
assert(hp(r) === START_HP, "leather: the first hit of a floor is turned");
wait(r);
assert(hp(r) === START_HP - 1, "…the second is not");
r = scene();
r.player.armour = "chain";
hold(put(r, "charger", 7, 6)).st.stunned = 0;
wait(r);
assert(hp(r) === START_HP - 1, "chain: hard hits lose 1");

// ---- items
r = scene();
r.player.items = ["draught", "blink"];
assert(!act(r, { t: "use", slot: 0 }), "draught: not at full health");
r.player.hp = 3;
assert(act(r, { t: "use", slot: 0 }) && hp(r) === 8 && r.player.items[0] === null, "draught: heals 5 and is used up");
hold(put(r, "husk", 7, 6));
r.player.facing = RIGHT;
act(r, { t: "use", slot: 1 });
assert(r.player.pos === at(9, 6), "blink: three cells ahead, past an enemy");
r = scene();
r.player.items = ["smoke", "frost"];
a = put(r, "husk", 8, 6);
b = put(r, "husk", 6, 9);
act(r, { t: "use", slot: 0 });
assert(a.st.stunned > 0 && b.st.stunned > 0, "smoke: stuns what is near");
act(r, { t: "use", slot: 1 });
assert(a.st.chilled > 0, "frost flask: chills");
r = newRun(5, KITS[0]!, ALL);
r.player.items = ["map", null];
act(r, { t: "use", slot: 0 });
assert(r.seen.every(Boolean), "scroll of mapping: the floor is revealed");
r = scene(["alchemist"]);
r.player.items = ["smoke", "smoke"];
act(r, { t: "use", slot: 0 });
act(r, { t: "use", slot: 1 });
assert(r.player.items[0] === null && r.player.items[1] === "smoke", "alchemist: every second item is kept");

// ---- gear on the floor swaps with what you carry
r = scene();
r.loot = [{ pos: at(7, 6), item: { slot: "weapon", id: "axe" } }];
go(r, RIGHT);
assert(r.player.weapon === "axe" && r.loot[0]!.item.slot === "weapon" && r.loot[0]!.item.id === "sword", "weapons swap; the old one stays behind");
r = scene();
r.loot = [{ pos: at(7, 6), item: { slot: "charm", id: "vigor" } }];
go(r, RIGHT);
assert(r.player.maxHp === START_HP + 3 && r.loot.length === 0, "vigor charm: more health");
r = scene();
r.player.items = ["draught", "draught"];
r.loot = [{ pos: at(7, 6), item: { slot: "consumable", id: "fire" } }];
go(r, RIGHT);
assert(r.loot.length === 1, "full hands leave the item on the floor");

// ---- crumbling floor
r = scene();
r.tiles[at(7, 6)] = "crumble";
go(r, RIGHT);
go(r, RIGHT);
assert(r.tiles[at(7, 6)] === "pit" && !go(r, LEFT), "crumbling floor gives way behind you");

// ---- unlocks
assert(availableKits([]).length === 1 && availableKits(["floor3", "boss1", "floor6"]).length === 4, "kits unlock with milestones");
assert(relicPool([]).length === 20 && relicPool(["floor3", "boss1", "floor6", "win"]).length === RELICS.length, "relics join the pool with milestones");
assert(milestonesFor(2, false).length === 0 && milestonesFor(5, false).join() === "floor3,boss1" && milestonesFor(8, true).includes("win"), "milestones by depth");

// ---- determinism and saving
const replay = (seed: number, actions: number) => {
  const run = newRun(seed, KITS[0]!, ALL);
  const memory = newBotMemory();
  for (let i = 0; i < actions && run.phase !== "dead" && run.phase !== "won"; i += 1) {
    if (!act(run, botAction(run, memory))) act(run, { t: "wait" });
    memory.visits.set(run.player.pos, (memory.visits.get(run.player.pos) ?? 0) + 1);
  }
  return run;
};
assert(JSON.stringify(replay(77, 150)) === JSON.stringify(replay(77, 150)), "same seed and inputs → same run");
assert(JSON.stringify(replay(77, 150)) !== JSON.stringify(replay(78, 150)), "another seed, another run");
// A run saved mid-floor and loaded again carries on identically.
const live = replay(91, 60);
const loaded = JSON.parse(JSON.stringify(live)) as Run;
for (const d of [RIGHT, UP, UP, LEFT, DOWN, RIGHT, RIGHT, DOWN]) {
  go(live, d);
  go(loaded, d);
}
assert(JSON.stringify(live) === JSON.stringify(loaded), "save and resume changes nothing");

// ---- balance: the scripted player (one move of look-ahead, far weaker
// than a person) nearly always clears floor 1 and sometimes wins.
let cleared = 0;
const SEEDS = 200;
for (let seed = 1; seed <= SEEDS; seed += 1) {
  const run = playOut(newRun(seed * 7919, KITS[0]!, ALL), 600, 2);
  if (run.depth >= 2) cleared += 1;
}
assert(cleared >= SEEDS * 0.95, `floor 1 cleared in ${cleared}/${SEEDS} runs (need 95%)`);
let wins = 0;
let depthSum = 0;
const FULL = 40;
for (let seed = 1; seed <= FULL; seed += 1) {
  const run = playOut(newRun(seed * 7919, KITS[0]!, ALL));
  if (run.phase === "won") wins += 1;
  depthSum += run.depth;
}
assert(wins >= 1, `the scripted player wins sometimes (${wins}/${FULL})`);
assert(depthSum / FULL >= 4, `…and usually gets past the first boss (average floor ${(depthSum / FULL).toFixed(1)})`);

console.log(`delve engine selftest ok (floor 1: ${cleared}/${SEEDS}, wins: ${wins}/${FULL}, average floor ${(depthSum / FULL).toFixed(1)})`);
