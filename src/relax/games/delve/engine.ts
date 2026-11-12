/**
 * Inkdelve (#179): the rules. Turn-based — the world moves only when the
 * player acts. Pure and deterministic: `act(run, action)` advances a run
 * using the run's own seeded generator, so the same seed and the same
 * inputs always give the same run. The whole `Run` is plain JSON, so it can
 * be saved mid-floor.
 */
import {
  ARMOUR_IDS,
  CHARM_IDS,
  CONSUMABLE_IDS,
  ENEMIES,
  LAST_FLOOR,
  PRICES,
  WEAPONS,
  WEAPON_IDS,
  type ArmourId,
  type CharmId,
  type ConsumableId,
  type EnemyKind,
  type Item,
  type Kit,
  type KitId,
  type RelicId,
  type WeaponId,
} from "./content";
import { generateFloor, type Elite } from "./generate";
import {
  CELLS,
  at,
  chebyshev,
  distances,
  inside,
  manhattan,
  pick,
  rand,
  randInt,
  sees,
  shuffle,
  step,
  walkable,
  xOf,
  yOf,
  type Tile,
} from "./grid";

export type Status = { burning: number; chilled: number; stunned: number; shielded: number; poisoned: number };
export type StatusId = keyof Status;

export type PlanKind = "blast" | "charge" | "flood" | "volley" | "emerge" | "slam";
/** A telegraphed attack: it lands on `cells` after `in` more enemy turns. */
export type Plan = { kind: PlanKind; cells: number[]; in: number; dmg: number };

export type Enemy = {
  id: number;
  kind: EnemyKind;
  pos: number;
  hp: number;
  maxHp: number;
  st: Status;
  /** Has noticed the player. Unaware enemies stand still. */
  alert: boolean;
  elite: Elite | null;
  facing: number;
  cd: number;
  plan: Plan | null;
  /** Split-off slime: does not split again. */
  small: boolean;
  /** Boss phase (1 or 2). */
  phase: number;
  /** Already chilled once by the frost charm. */
  frosted: boolean;
  /** Brood: health when it last slipped away. */
  mark: number;
};

export type Player = {
  pos: number;
  hp: number;
  maxHp: number;
  weapon: WeaponId;
  armour: ArmourId;
  charm: CharmId;
  items: (ConsumableId | null)[];
  relics: RelicId[];
  gold: number;
  st: Status;
  facing: number;
  /** Bow: an arrow is nocked. Any action that is not a shot reloads. */
  loaded: boolean;
  /** Moves since the last attack (momentum). */
  steps: number;
  attacks: number;
  kills: number;
  hitsTaken: number;
  itemsUsed: number;
  secondWindUsed: boolean;
};

export type Phase = "play" | "reward" | "shop" | "shrine" | "dead" | "won";

export type Ware =
  | { type: "item"; item: Item }
  | { type: "relic"; id: RelicId }
  | { type: "heal" };
export type ShopOffer = { ware: Ware; price: number; sold: boolean };

/** `key` is an i18n key under `relax.delve.log`; values starting with `$` are keys too. */
export type LogEntry = { key: string; vars?: Record<string, string | number> };

/** What happened, for the renderer to animate. Never read back by the rules. */
export type Fx =
  | { type: "move"; id: number; from: number; to: number }
  | { type: "hit"; pos: number; dmg: number; target: "player" | "enemy" }
  | { type: "die"; pos: number; kind: EnemyKind }
  | { type: "shot"; from: number; to: number }
  | { type: "burst"; cells: number[]; kind: PlanKind }
  | { type: "heal"; pos: number; n: number }
  | { type: "status"; pos: number; status: StatusId }
  | { type: "block"; pos: number }
  | { type: "descend" };

export type Run = {
  seed: number;
  rng: number;
  daily: boolean;
  kit: KitId;
  /** Relics that can still be offered. */
  pool: RelicId[];
  depth: number;
  tiles: Tile[];
  seen: boolean[];
  visible: boolean[];
  exit: number;
  exitOpen: boolean;
  player: Player;
  enemies: Enemy[];
  loot: { pos: number; item: Item }[];
  chests: { pos: number; mimic: boolean }[];
  phase: Phase;
  /** Relics on offer after a floor, or the single shrine relic. */
  offer: RelicId[];
  shop: ShopOffer[] | null;
  turn: number;
  /** Player actions taken in the whole run. */
  actions: number;
  nextId: number;
  /** Enemy turns still skipped at the start of a floor (ambush relic). */
  ambush: number;
  openerUsed: boolean;
  leatherUsed: boolean;
  cause: EnemyKind | StatusId | null;
  log: LogEntry[];
  fx: Fx[];
};

export type Action =
  | { t: "move"; d: number }
  | { t: "wait" }
  | { t: "use"; slot: number }
  /** Choose in a reward / shop / shrine; -1 skips or leaves. */
  | { t: "pick"; i: number };

export const START_HP = 12;
const SIGHT = 6;
const noStatus = (): Status => ({ burning: 0, chilled: 0, stunned: 0, shielded: 0, poisoned: 0 });

// ---------------------------------------------------------------- helpers

const has = (run: Run, relic: RelicId): boolean => run.player.relics.includes(relic);

function say(run: Run, key: string, vars?: LogEntry["vars"]): void {
  run.log.push(vars ? { key, vars } : { key });
  if (run.log.length > 30) run.log.splice(0, run.log.length - 30);
}

function fx(run: Run, e: Fx): void {
  if (run.fx.length < 200) run.fx.push(e);
}

/** Take the animation events gathered so far (renderer side). */
export function drainFx(run: Run): Fx[] {
  const out = run.fx;
  run.fx = [];
  return out;
}

export function enemyAt(run: Run, pos: number): Enemy | null {
  for (const e of run.enemies) if (e.pos === pos && e.hp > 0) return e;
  return null;
}

const chestAt = (run: Run, pos: number) => run.chests.find((c) => c.pos === pos) ?? null;

/** Nothing stands here and it can be stood on. */
function freeCell(run: Run, pos: number): boolean {
  return pos >= 0 && walkable(run.tiles[pos]) && pos !== run.player.pos && !enemyAt(run, pos) && !chestAt(run, pos);
}

function dirTowards(from: number, to: number): number {
  const dx = xOf(to) - xOf(from);
  const dy = yOf(to) - yOf(from);
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 1 : 3;
  return dy >= 0 ? 2 : 0;
}

function reveal(run: Run): void {
  run.seen = run.seen.map(() => true);
}

/** Recompute what the player sees from where they stand. */
export function look(run: Run): void {
  const p = run.player.pos;
  for (let i = 0; i < CELLS; i += 1) {
    const v = chebyshev(p, i) <= SIGHT && sees(run.tiles, p, i);
    run.visible[i] = v;
    if (v) run.seen[i] = true;
  }
}

/** Leaving a crumbling tile makes it give way. */
function leave(run: Run, pos: number): void {
  if (run.tiles[pos] === "crumble") run.tiles[pos] = "pit";
}

function addStatus(run: Run, target: { st: Status; pos: number }, status: StatusId, turns: number): void {
  if (status === "burning" && run.tiles[target.pos] === "water") return;
  if (target.st[status] < turns) target.st[status] = turns;
  fx(run, { type: "status", pos: target.pos, status });
}

// ------------------------------------------------------------- run set-up

/** Add an enemy to the floor (also used by the selftests to stage a scene). */
export function spawn(run: Run, kind: EnemyKind, pos: number, elite: Elite | null = null): Enemy {
  const def = ENEMIES[kind];
  let hp = def.hp + (def.boss ? 0 : Math.floor((run.depth - 1) / 3));
  if (elite === "tough") hp = Math.ceil(hp * 1.5);
  const e: Enemy = {
    id: run.nextId,
    kind,
    pos,
    hp,
    maxHp: hp,
    st: noStatus(),
    alert: false,
    elite,
    facing: 2,
    cd: kind === "tide" || kind === "brood" ? 2 : 0,
    plan: null,
    small: false,
    phase: 1,
    frosted: false,
    mark: hp,
  };
  run.nextId += 1;
  run.enemies.push(e);
  return e;
}

function enterFloor(run: Run): void {
  const floor = generateFloor(run, run.depth);
  run.tiles = floor.tiles;
  run.exit = floor.exit;
  run.exitOpen = floor.boss == null;
  run.seen = Array<boolean>(CELLS).fill(false);
  run.visible = Array<boolean>(CELLS).fill(false);
  run.enemies = [];
  run.loot = [];
  run.chests = floor.chests;
  run.shop = null;
  run.offer = [];
  run.turn = 0;
  run.openerUsed = false;
  run.leatherUsed = false;
  run.ambush = has(run, "ambush") ? 2 : 0;
  const p = run.player;
  p.pos = floor.entrance;
  p.st = noStatus();
  p.loaded = true;
  p.steps = 0;
  if (has(run, "stoneskin")) p.st.shielded = 1;
  for (const s of floor.spawns) spawn(run, s.kind, s.pos, s.elite);
  if (has(run, "cartographer") || p.charm === "sight") reveal(run);
  look(run);
  say(run, floor.boss ? "bossFloor" : "floor", { n: run.depth, who: floor.boss ? `$enemy.${floor.boss}` : "" });
}

export function newRun(seed: number, kit: Kit, pool: readonly RelicId[], daily = false): Run {
  const run: Run = {
    seed: seed >>> 0,
    rng: seed >>> 0,
    daily,
    kit: kit.id,
    pool: [...pool],
    depth: 1,
    tiles: [],
    seen: [],
    visible: [],
    exit: 0,
    exitOpen: true,
    player: {
      pos: 0,
      hp: START_HP,
      maxHp: START_HP,
      weapon: kit.weapon,
      armour: kit.armour,
      charm: "none",
      items: [kit.items[0] ?? null, kit.items[1] ?? null],
      relics: [],
      gold: 0,
      st: noStatus(),
      facing: 0,
      loaded: true,
      steps: 0,
      attacks: 0,
      kills: 0,
      hitsTaken: 0,
      itemsUsed: 0,
      secondWindUsed: false,
    },
    enemies: [],
    loot: [],
    chests: [],
    phase: "play",
    offer: [],
    shop: null,
    turn: 0,
    actions: 0,
    nextId: 1,
    ambush: 0,
    openerUsed: false,
    leatherUsed: false,
    cause: null,
    log: [],
    fx: [],
  };
  enterFloor(run);
  return run;
}

export function scoreOf(run: Run): number {
  return (run.depth - 1) * 100 + run.player.kills * 5 + run.player.gold + (run.phase === "won" ? 500 : 0);
}

// ------------------------------------------------------------------ damage

function heal(run: Run, n: number): void {
  const p = run.player;
  const got = Math.min(n, p.maxHp - p.hp);
  if (got <= 0) return;
  p.hp += got;
  fx(run, { type: "heal", pos: p.pos, n: got });
}

function hurtPlayer(run: Run, amount: number, by: Enemy | StatusId): void {
  const p = run.player;
  if (run.phase !== "play" || amount <= 0) return;
  const attacker = typeof by === "string" ? null : by;
  let n = amount;
  if (attacker) {
    p.hitsTaken += 1;
    if (has(run, "evasion") && p.hitsTaken % 6 === 0) {
      fx(run, { type: "block", pos: p.pos });
      say(run, "dodge");
      return;
    }
    if (p.st.shielded > 0) {
      p.st.shielded = 0;
      fx(run, { type: "block", pos: p.pos });
      say(run, "blocked", { who: "$you" });
      return;
    }
    if (p.armour === "leather" && !run.leatherUsed) {
      run.leatherUsed = true;
      fx(run, { type: "block", pos: p.pos });
      say(run, "blocked", { who: "$you" });
      return;
    }
    if (p.armour === "chain" && n >= 2) n -= 1;
    if (has(run, "waterborne") && run.tiles[p.pos] === "water") n -= 1;
    if (n <= 0) {
      fx(run, { type: "block", pos: p.pos });
      return;
    }
  }
  p.hp -= n;
  fx(run, { type: "hit", pos: p.pos, dmg: n, target: "player" });
  if (attacker) {
    say(run, "hitYou", { who: `$enemy.${attacker.kind}`, n });
    if (attacker.elite === "burning") addStatus(run, p, "burning", 2);
    if ((p.armour === "spiked" || has(run, "thorns")) && attacker.hp > 0) hurtEnemy(run, attacker, 1, true);
  }
  if (p.hp <= 0) {
    if (has(run, "secondwind") && !p.secondWindUsed) {
      p.secondWindUsed = true;
      p.hp = 3;
      say(run, "secondWind");
      return;
    }
    p.hp = 0;
    run.phase = "dead";
    run.cause = attacker ? attacker.kind : (by as StatusId);
    say(run, "died");
  }
}

/** Push an enemy one cell. Hitting something hurts; a pit swallows it. */
function push(run: Run, e: Enemy, dir: number, collide: boolean): void {
  if (e.hp <= 0 || ENEMIES[e.kind].boss || e.kind === "sentry") return;
  const dest = step(e.pos, dir);
  if (dest >= 0 && run.tiles[dest] === "pit") {
    fx(run, { type: "move", id: e.id, from: e.pos, to: dest });
    e.pos = dest;
    say(run, "fell", { who: `$enemy.${e.kind}` });
    kill(run, e);
    return;
  }
  if (freeCell(run, dest)) {
    fx(run, { type: "move", id: e.id, from: e.pos, to: dest });
    leave(run, e.pos);
    e.pos = dest;
    if (run.tiles[dest] === "water") e.st.burning = 0;
    return;
  }
  if (!collide) return;
  const other = dest >= 0 ? enemyAt(run, dest) : null;
  if (dest >= 0 && run.tiles[dest] === "brazier") addStatus(run, e, "burning", 3);
  addStatus(run, e, "stunned", 1);
  hurtEnemy(run, e, 2, true);
  if (other) hurtEnemy(run, other, 1, true);
}

function kill(run: Run, e: Enemy): void {
  const p = run.player;
  e.hp = 0;
  e.plan = null;
  run.enemies = run.enemies.filter((x) => x !== e);
  fx(run, { type: "die", pos: e.pos, kind: e.kind });
  say(run, "dies", { who: `$enemy.${e.kind}` });
  p.kills += 1;
  p.gold += Math.ceil(ENEMIES[e.kind].gold * (has(run, "goldlust") ? 1.5 : 1));
  if (has(run, "leech") && p.kills % 5 === 0) heal(run, 1);
  if (e.kind === "mimic") run.loot.push({ pos: e.pos, item: rollItem(run) });
  if (ENEMIES[e.kind].boss) {
    run.exitOpen = true;
    say(run, "bossDown", { who: `$enemy.${e.kind}` });
  }
  const near = run.enemies.filter((o) => manhattan(o.pos, e.pos) === 1);
  for (const o of near) {
    if (has(run, "embers")) addStatus(run, o, "burning", 3);
    if (has(run, "shove")) push(run, o, dirTowards(e.pos, o.pos), true);
  }
}

/** Damage an enemy. `plain` skips on-hit extras (status ticks, thorns, splash). */
function hurtEnemy(run: Run, e: Enemy, amount: number, plain = false): number {
  if (e.hp <= 0 || amount <= 0) return 0;
  e.alert = true;
  if (e.st.shielded > 0 && !plain) {
    e.st.shielded = 0;
    fx(run, { type: "block", pos: e.pos });
    return 0;
  }
  e.hp -= amount;
  fx(run, { type: "hit", pos: e.pos, dmg: amount, target: "enemy" });
  if (e.hp <= 0) {
    kill(run, e);
    return amount;
  }
  // Slimes split when they survive a hit.
  if (e.kind === "slime" && !e.small && e.hp >= 2) {
    for (let d = 0; d < 4; d += 1) {
      const spot = step(e.pos, d);
      if (!freeCell(run, spot)) continue;
      const child = spawn(run, "slime", spot);
      child.small = true;
      child.alert = true;
      child.hp = child.maxHp = Math.floor(e.hp / 2);
      e.hp = Math.ceil(e.hp / 2);
      e.small = true;
      say(run, "splits", { who: "$enemy.slime" });
      break;
    }
  }
  // Bosses change behaviour at half health.
  if (ENEMIES[e.kind].boss && e.phase === 1 && e.hp <= e.maxHp / 2) {
    e.phase = 2;
    e.cd = 0;
    say(run, "enrages", { who: `$enemy.${e.kind}` });
  }
  return amount;
}

// ------------------------------------------------------------ player turn

/** Damage of one player attack against one enemy, after every modifier. */
function attackDamage(run: Run, e: Enemy, base: number, first: boolean): number {
  const p = run.player;
  let n = base;
  if (has(run, "glass")) n += 2;
  if (has(run, "momentum") && p.steps >= 3) n += 2;
  if (has(run, "executioner") && e.hp <= e.maxHp / 2) n += 1;
  if (has(run, "frostbite") && e.st.chilled > 0) n += 1;
  if (has(run, "backstab") && (e.st.stunned > 0 || !e.alert)) n += 1;
  if (has(run, "banker")) n += Math.min(2, Math.floor(p.gold / 40));
  // A dagger strikes twice when the target has not noticed you.
  if (p.weapon === "dagger" && !e.alert) n *= 2;
  if (first && has(run, "opener") && !run.openerUsed) {
    run.openerUsed = true;
    n *= 2;
  }
  return n;
}

function strike(run: Run, e: Enemy, base: number, dir: number, first: boolean): void {
  const p = run.player;
  // A shieldbearer turns blows from the side it faces.
  if (e.kind === "shield" && e.st.stunned === 0 && step(e.pos, e.facing) === p.pos) {
    e.alert = true;
    fx(run, { type: "block", pos: e.pos });
    say(run, "blocked", { who: "$enemy.shield" });
    return;
  }
  const n = attackDamage(run, e, base, first);
  const dealt = hurtEnemy(run, e, n);
  if (dealt > 0) say(run, "youHit", { who: `$enemy.${e.kind}`, n: dealt });
  if (e.hp <= 0) return;
  if (p.charm === "ember" && p.attacks % 3 === 0) addStatus(run, e, "burning", 3);
  if (p.charm === "frost" && !e.frosted) {
    e.frosted = true;
    addStatus(run, e, "chilled", 3);
  }
  if (has(run, "stunning") && p.attacks % 4 === 0) addStatus(run, e, "stunned", 1);
  if (p.weapon === "hammer") push(run, e, dir, true);
}

/** Cells the current weapon would hit when attacking in a direction. */
export function attackCells(run: Run, dir: number): number[] {
  const p = run.player;
  const first = step(p.pos, dir);
  if (first < 0) return [];
  if (p.weapon === "spear") {
    const second = run.tiles[first] === "wall" ? -1 : step(first, dir);
    return second >= 0 ? [first, second] : [first];
  }
  if (p.weapon === "axe") {
    const side = dir % 2 === 0 ? [1, 3] : [0, 2];
    return [first, ...side.map((d) => step(first, d)).filter((c) => c >= 0)];
  }
  return [first];
}

/** First enemy an arrow would reach in a direction, if the bow is ready. */
function bowTarget(run: Run, dir: number): Enemy | null {
  const p = run.player;
  if (p.weapon !== "bow" || !p.loaded) return null;
  let pos = p.pos;
  for (let i = 0; i < 5; i += 1) {
    pos = step(pos, dir);
    if (pos < 0 || run.tiles[pos] === "wall" || run.tiles[pos] === "grass" || chestAt(run, pos)) return null;
    const e = enemyAt(run, pos);
    if (e) return e;
  }
  return null;
}

function rollItem(run: Run): Item {
  const p = run.player;
  const roll = rand(run);
  if (roll < 0.45) return { slot: "consumable", id: pick(run, CONSUMABLE_IDS) };
  if (roll < 0.72) return { slot: "weapon", id: pick(run, WEAPON_IDS.filter((w) => w !== p.weapon)) };
  if (roll < 0.88) return { slot: "armour", id: pick(run, ARMOUR_IDS.filter((a) => a !== p.armour && a !== "cloth")) };
  return { slot: "charm", id: pick(run, CHARM_IDS.filter((c) => c !== p.charm && c !== "none")) };
}

function setCharm(run: Run, next: CharmId): void {
  const p = run.player;
  if (p.charm === "vigor") {
    p.maxHp -= 3;
    p.hp = Math.min(p.hp, p.maxHp);
  }
  p.charm = next;
  if (next === "vigor") {
    p.maxHp += 3;
    p.hp += 3;
  }
  if (next === "sight") reveal(run);
}

/** Equip gear; returns what was worn before, if it is worth leaving behind. */
function equip(run: Run, item: Item): Item | null {
  const p = run.player;
  if (item.slot === "weapon") {
    const old = p.weapon;
    p.weapon = item.id;
    p.loaded = true;
    return { slot: "weapon", id: old };
  }
  if (item.slot === "armour") {
    const old = p.armour;
    p.armour = item.id;
    return old === "cloth" ? null : { slot: "armour", id: old };
  }
  if (item.slot === "charm") {
    const old = p.charm;
    setCharm(run, item.id);
    return old === "none" ? null : { slot: "charm", id: old };
  }
  return null;
}

function addRelic(run: Run, id: RelicId): void {
  const p = run.player;
  if (p.relics.includes(id)) return;
  p.relics.push(id);
  run.pool = run.pool.filter((r) => r !== id);
  if (id === "sturdy") {
    p.maxHp += 4;
    p.hp += 4;
  } else if (id === "glass") {
    p.maxHp = Math.max(3, p.maxHp - 3);
    p.hp = Math.min(p.hp, p.maxHp);
  } else if (id === "cartographer") {
    reveal(run);
  }
  say(run, "relic", { item: `$relic.${id}.name` });
}

function pickUp(run: Run): void {
  const p = run.player;
  const i = run.loot.findIndex((l) => l.pos === p.pos);
  if (i < 0) return;
  const { item } = run.loot[i]!;
  if (item.slot === "consumable") {
    const slot = p.items.indexOf(null);
    if (slot < 0) {
      say(run, "handsFull", { item: `$item.${item.id}` });
      return;
    }
    p.items[slot] = item.id;
    run.loot.splice(i, 1);
    say(run, "pickUp", { item: `$item.${item.id}` });
    return;
  }
  // Gear swaps with what you wear; the old piece stays on the floor.
  const old = equip(run, item);
  say(run, "pickUp", { item: `$${item.slot}.${item.id}` });
  if (old) run.loot[i] = { pos: p.pos, item: old };
  else run.loot.splice(i, 1);
}

function openChest(run: Run, pos: number): void {
  const chest = chestAt(run, pos)!;
  run.chests = run.chests.filter((c) => c !== chest);
  if (chest.mimic) {
    const m = spawn(run, "mimic", pos);
    m.alert = true;
    // It needs a moment to unfold, so the surprise is not a free hit.
    m.st.stunned = 1;
    say(run, "mimic");
    return;
  }
  const p = run.player;
  run.loot.push({ pos, item: rollItem(run) });
  p.gold += Math.ceil((4 + randInt(run, 6)) * (has(run, "goldlust") ? 1.5 : 1));
  if (has(run, "scavenger")) {
    const slot = p.items.indexOf(null);
    if (slot >= 0) p.items[slot] = pick(run, CONSUMABLE_IDS);
    else p.gold += 6;
  }
  say(run, "chest");
}

function relicOffer(run: Run, n: number): RelicId[] {
  const pool = shuffle(run, run.pool.filter((r) => !has(run, r)));
  return pool.slice(0, n);
}

function stockShop(run: Run): ShopOffer[] {
  const price = (n: number) => Math.ceil(n * (has(run, "haggler") ? 0.7 : 1));
  const offers: ShopOffer[] = [
    { ware: { type: "item", item: { slot: "consumable", id: pick(run, CONSUMABLE_IDS) } }, price: price(PRICES.consumable), sold: false },
  ];
  const relic = relicOffer(run, 1)[0];
  if (relic && rand(run) < 0.6) offers.push({ ware: { type: "relic", id: relic }, price: price(PRICES.relic), sold: false });
  else {
    let gear = rollItem(run);
    while (gear.slot === "consumable") gear = rollItem(run);
    offers.push({ ware: { type: "item", item: gear }, price: price(PRICES.gear), sold: false });
  }
  offers.push({ ware: { type: "heal" }, price: price(PRICES.heal), sold: false });
  return offers;
}

function nextFloor(run: Run): void {
  run.depth += 1;
  fx(run, { type: "descend" });
  enterFloor(run);
  heal(run, 2 + (has(run, "medic") ? 1 : 0));
}

/** After moving onto a cell: loot, water, the exit, shops and shrines. */
function arrive(run: Run): void {
  const p = run.player;
  const tile = run.tiles[p.pos];
  if (tile === "water") p.st.burning = 0;
  pickUp(run);
  if (tile === "exit" && run.exitOpen) {
    if (run.depth >= LAST_FLOOR) {
      run.phase = "won";
      say(run, "won");
      return;
    }
    run.offer = relicOffer(run, 3);
    if (run.offer.length === 0) nextFloor(run);
    else run.phase = "reward";
  } else if (tile === "shop") {
    run.shop ??= stockShop(run);
    run.phase = "shop";
  } else if (tile === "shrine") {
    run.offer = relicOffer(run, 1);
    if (run.offer.length > 0) run.phase = "shrine";
  }
}

function consumeItem(run: Run, slot: number): boolean {
  const p = run.player;
  const id = p.items[slot];
  if (!id) return false;
  const near = (r: number) => run.enemies.filter((e) => chebyshev(e.pos, p.pos) <= r && run.visible[e.pos]);
  if (id === "draught") {
    if (p.hp >= p.maxHp) return false;
    heal(run, 5 + (has(run, "medic") ? 3 : 0));
    p.st.poisoned = 0;
  } else if (id === "blink") {
    // Up to three cells ahead, over anything but walls.
    let dest = -1;
    let pos = p.pos;
    for (let i = 0; i < 3; i += 1) {
      pos = step(pos, p.facing);
      if (pos < 0 || run.tiles[pos] === "wall") break;
      if (freeCell(run, pos)) dest = pos;
    }
    if (dest < 0) return false;
    fx(run, { type: "move", id: 0, from: p.pos, to: dest });
    leave(run, p.pos);
    p.pos = dest;
  } else if (id === "smoke") {
    for (const e of near(3)) addStatus(run, e, "stunned", 2);
  } else if (id === "fire") {
    for (const e of near(2)) addStatus(run, e, "burning", 4);
  } else if (id === "frost") {
    for (const e of near(3)) addStatus(run, e, "chilled", 5);
  } else {
    reveal(run);
  }
  p.itemsUsed += 1;
  // Alchemist: every second item is not used up.
  if (!(has(run, "alchemist") && p.itemsUsed % 2 === 0)) p.items[slot] = null;
  say(run, "use", { item: `$item.${id}` });
  if (id === "blink") arrive(run);
  return true;
}

/** One player move / attack. False when nothing happened (a wall). */
function moveOrAttack(run: Run, dir: number): boolean {
  const p = run.player;
  p.facing = dir;
  const target = step(p.pos, dir);
  if (target < 0) return false;

  const shot = bowTarget(run, dir);
  if (shot) {
    p.attacks += 1;
    p.loaded = false;
    fx(run, { type: "shot", from: p.pos, to: shot.pos });
    strike(run, shot, WEAPONS.bow.dmg, dir, true);
    p.steps = 0;
    return true;
  }

  const cells = attackCells(run, dir);
  const victims = cells.map((c) => enemyAt(run, c)).filter((e): e is Enemy => e != null);
  // A spear reaches the second cell; other weapons need a target right in front.
  const engaged = p.weapon === "spear" ? victims.length > 0 : enemyAt(run, target) != null;
  if (engaged) {
    p.attacks += 1;
    const base = p.weapon === "bow" ? 1 : WEAPONS[p.weapon].dmg;
    victims.forEach((e, i) => strike(run, e, base, dir, i === 0));
    p.steps = 0;
    p.loaded = true;
    return true;
  }

  if (chestAt(run, target)) {
    openChest(run, target);
    p.loaded = true;
    return true;
  }
  if (!walkable(run.tiles[target])) return false;
  fx(run, { type: "move", id: 0, from: p.pos, to: target });
  leave(run, p.pos);
  p.pos = target;
  p.steps += 1;
  p.loaded = true;
  arrive(run);
  return true;
}

// -------------------------------------------------------------- enemy turn

/** Does this enemy get to act on this turn (slow and chilled ones skip)? */
function actsOn(e: Enemy, turn: number): boolean {
  if (e.st.stunned > 0) return false;
  if (e.kind === "shield" && (turn + e.id) % 2 !== 0) return false;
  if (e.st.chilled > 0 && (turn + e.id) % 2 === 0) return false;
  return true;
}

function moveEnemy(run: Run, e: Enemy, to: number): void {
  fx(run, { type: "move", id: e.id, from: e.pos, to });
  e.facing = dirTowards(e.pos, to);
  leave(run, e.pos);
  e.pos = to;
  if (run.tiles[to] === "water") e.st.burning = 0;
}

/** Step to the free neighbour that is best by `better`. */
function stepBy(run: Run, e: Enemy, dist: Int16Array, away: boolean): boolean {
  let best = -1;
  let bestD = dist[e.pos]!;
  for (let d = 0; d < 4; d += 1) {
    const n = step(e.pos, d);
    if (!freeCell(run, n) || dist[n] === -1) continue;
    if (away ? dist[n]! > bestD : dist[n]! < bestD) {
      best = n;
      bestD = dist[n]!;
    }
  }
  if (best < 0) return false;
  moveEnemy(run, e, best);
  return true;
}

function melee(run: Run, e: Enemy): boolean {
  if (manhattan(e.pos, run.player.pos) !== 1) return false;
  e.facing = dirTowards(e.pos, run.player.pos);
  hurtPlayer(run, ENEMIES[e.kind].dmg, e);
  return true;
}

/** Straight orthogonal line to the player with nothing in the way, or null. */
function clearLine(run: Run, from: number, maxLen: number): { dir: number; len: number } | null {
  const p = run.player.pos;
  if (xOf(from) !== xOf(p) && yOf(from) !== yOf(p)) return null;
  const dir = dirTowards(from, p);
  let pos = from;
  for (let len = 1; len <= maxLen; len += 1) {
    pos = step(pos, dir);
    if (pos < 0) return null;
    if (pos === p) return { dir, len };
    if (!walkable(run.tiles[pos]) || run.tiles[pos] === "grass" || enemyAt(run, pos) || chestAt(run, pos)) return null;
  }
  return null;
}

function around(pos: number, radius: number): number[] {
  const out: number[] = [];
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const x = xOf(pos) + dx;
      const y = yOf(pos) + dy;
      if (inside(x, y)) out.push(at(x, y));
    }
  }
  return out;
}

function summon(run: Run, boss: Enemy, kind: EnemyKind, count: number): void {
  const spots = shuffle(run, around(boss.pos, 2).filter((c) => freeCell(run, c)));
  for (const spot of spots.slice(0, count)) {
    const minion = spawn(run, kind, spot);
    minion.alert = true;
    minion.st.stunned = 1;
  }
  if (spots.length > 0) say(run, "summons", { who: `$enemy.${boss.kind}`, target: `$enemy.${kind}` });
}

/** A telegraphed attack lands. */
function resolvePlan(run: Run, e: Enemy): void {
  const plan = e.plan!;
  const p = run.player;
  e.plan = null;
  fx(run, { type: "burst", cells: plan.cells, kind: plan.kind });
  if (plan.kind === "charge") {
    for (const cell of plan.cells) {
      if (cell === p.pos) {
        hurtPlayer(run, plan.dmg, e);
        break;
      }
      if (!freeCell(run, cell)) break;
      moveEnemy(run, e, cell);
    }
    e.cd = 2;
    return;
  }
  if (plan.kind === "emerge") {
    const dest = plan.cells[0]!;
    if (dest === p.pos) hurtPlayer(run, plan.dmg, e);
    else if (freeCell(run, dest)) moveEnemy(run, e, dest);
    e.cd = 1;
    return;
  }
  if (plan.cells.includes(p.pos)) hurtPlayer(run, plan.dmg, e);
  if (plan.kind === "blast") {
    // A bomber's blast hurts everything near it, and ends it.
    for (const o of [...run.enemies]) {
      if (o !== e && plan.cells.includes(o.pos)) hurtEnemy(run, o, plan.dmg, true);
    }
    e.hp = 0;
    run.enemies = run.enemies.filter((x) => x !== e);
    fx(run, { type: "die", pos: e.pos, kind: e.kind });
  } else if (plan.kind === "flood") {
    for (const cell of plan.cells) {
      const tile = run.tiles[cell];
      if (tile === "floor" || tile === "grass" || tile === "crumble") run.tiles[cell] = "water";
    }
  } else if (plan.kind === "volley") {
    e.cd = 1;
  }
}

function enemyAct(run: Run, e: Enemy, dist: Int16Array): void {
  const p = run.player;
  const def = ENEMIES[e.kind];
  const far = manhattan(e.pos, p.pos);

  if (e.plan) {
    e.plan.in -= 1;
    if (e.plan.in <= 0) resolvePlan(run, e);
    return;
  }
  if (e.cd > 0) e.cd -= 1;

  switch (e.kind) {
    case "husk":
    case "slime":
    case "mimic":
    case "shield":
      if (!melee(run, e)) stepBy(run, e, dist, false);
      return;
    case "swarmer": {
      // Quick: a step and a bite in the same turn.
      if (far !== 1) stepBy(run, e, dist, false);
      if (manhattan(e.pos, p.pos) === 1) {
        melee(run, e);
        if (run.phase === "play") addStatus(run, p, "poisoned", 1);
      } else {
        stepBy(run, e, dist, false);
      }
      return;
    }
    case "archer": {
      const line = clearLine(run, e.pos, 5);
      if (line && line.len > 1) {
        e.facing = line.dir;
        fx(run, { type: "shot", from: e.pos, to: p.pos });
        hurtPlayer(run, def.dmg, e);
      } else if (far <= 2) {
        if (!stepBy(run, e, dist, true)) melee(run, e);
      } else {
        stepBy(run, e, dist, false);
      }
      return;
    }
    case "charger": {
      const line = e.cd === 0 ? clearLine(run, e.pos, 7) : null;
      if (line && line.len >= 2) {
        // Wind up: the whole lane is marked, the dash comes next turn.
        const cells: number[] = [];
        let pos = e.pos;
        for (let i = 0; i < 7; i += 1) {
          pos = step(pos, line.dir);
          if (pos < 0 || !walkable(run.tiles[pos]) || chestAt(run, pos)) break;
          cells.push(pos);
        }
        e.facing = line.dir;
        e.plan = { kind: "charge", cells, in: 1, dmg: def.dmg };
      } else if (!melee(run, e)) {
        stepBy(run, e, dist, false);
      }
      return;
    }
    case "bomber":
      if (far <= 2 && sees(run.tiles, e.pos, p.pos)) {
        e.plan = { kind: "blast", cells: around(e.pos, 1), in: 2, dmg: def.dmg };
        say(run, "fuse", { who: "$enemy.bomber" });
      } else {
        stepBy(run, e, dist, false);
      }
      return;
    case "healer": {
      if (e.cd === 0) {
        const hurt = run.enemies
          .filter((o) => o !== e && o.hp < o.maxHp && chebyshev(o.pos, e.pos) <= 6 && sees(run.tiles, e.pos, o.pos))
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.id - b.id)[0];
        if (hurt) {
          hurt.hp = Math.min(hurt.maxHp, hurt.hp + 2);
          fx(run, { type: "heal", pos: hurt.pos, n: 2 });
          say(run, "heals", { who: "$enemy.healer", target: `$enemy.${hurt.kind}` });
          e.cd = 3;
          return;
        }
      }
      if (far <= 3) stepBy(run, e, dist, true);
      return;
    }
    case "burrower": {
      if (melee(run, e)) return;
      if (e.cd > 0) return;
      // Tunnels to a cell next to you; the spot is marked a turn ahead.
      const spots = [0, 1, 2, 3].map((d) => step(p.pos, d)).filter((c) => freeCell(run, c));
      if (spots.length > 0) e.plan = { kind: "emerge", cells: [pick(run, spots)], in: 1, dmg: def.dmg };
      return;
    }
    case "sentry":
      if (e.cd === 0 && chebyshev(e.pos, p.pos) <= 3) {
        const cells = around(e.pos, 2).filter((c) => c !== e.pos && walkable(run.tiles[c]) && sees(run.tiles, e.pos, c));
        e.plan = { kind: "volley", cells, in: 2, dmg: def.dmg };
      }
      return;
    case "tide": {
      if (e.cd === 0) {
        // Floods your row or column; in the second phase, both.
        const row: number[] = [];
        const col: number[] = [];
        for (let i = 0; i < CELLS; i += 1) {
          if (!walkable(run.tiles[i]) || i === e.pos) continue;
          if (yOf(i) === yOf(p.pos)) row.push(i);
          if (xOf(i) === xOf(p.pos)) col.push(i);
        }
        const cells = e.phase === 2 ? [...new Set([...row, ...col])] : rand(run) < 0.5 ? row : col;
        // A whole row is one step to leave; the cross of phase two needs two.
        e.plan = { kind: "flood", cells, in: e.phase === 2 ? 2 : 1, dmg: def.dmg };
        e.cd = e.phase === 2 ? 3 : 4;
        if (e.phase === 2 && run.enemies.filter((o) => o.kind === "swarmer").length === 0) summon(run, e, "swarmer", 2);
        return;
      }
      if (melee(run, e)) return;
      stepBy(run, e, dist, false);
      // At home in the water: a second stride.
      if (run.tiles[e.pos] === "water" && manhattan(e.pos, p.pos) > 1) stepBy(run, e, dist, false);
      return;
    }
    case "brood": {
      // After taking a few blows it slips away to a far corner of the hall.
      if (e.hp <= e.mark - (e.phase === 2 ? 4 : 5)) {
        const spots = [];
        for (let i = 0; i < CELLS; i += 1) if (freeCell(run, i) && manhattan(i, p.pos) >= 5) spots.push(i);
        if (spots.length > 0) {
          e.mark = e.hp;
          moveEnemy(run, e, pick(run, spots));
          return;
        }
      }
      if (e.cd === 0) {
        e.cd = 4;
        const minions = run.enemies.filter((o) => !ENEMIES[o.kind].boss).length;
        if (minions < (e.phase === 2 ? 3 : 2)) summon(run, e, e.phase === 2 ? "swarmer" : "husk", e.phase === 2 ? 2 : 1);
        // Second phase: the ground around you is about to be struck.
        if (e.phase === 2) e.plan = { kind: "slam", cells: around(p.pos, 1), in: 2, dmg: 3 };
        return;
      }
      melee(run, e);
      return;
    }
  }
}

function tickStatus(st: Status): void {
  for (const k of ["burning", "chilled", "stunned", "poisoned"] as const) if (st[k] > 0) st[k] -= 1;
}

function enemiesTurn(run: Run): void {
  const p = run.player;
  for (const e of [...run.enemies]) {
    if (run.phase !== "play") return;
    if (e.hp <= 0) continue;
    if (!e.alert) {
      // Noticing you costs them the turn.
      if (chebyshev(e.pos, p.pos) <= SIGHT && sees(run.tiles, e.pos, p.pos)) e.alert = true;
    } else {
      const turns = e.elite === "fast" ? 2 : 1;
      for (let i = 0; i < turns && e.hp > 0 && run.phase === "play"; i += 1) {
        if (!actsOn(e, run.turn)) break;
        // Other enemies and chests are obstacles for path-finding.
        const blocked = new Set<number>();
        for (const o of run.enemies) if (o !== e) blocked.add(o.pos);
        for (const c of run.chests) blocked.add(c.pos);
        enemyAct(run, e, distances(run.tiles, p.pos, blocked));
      }
    }
    if (e.hp <= 0) continue;
    if (e.st.burning > 0) hurtEnemy(run, e, 1 + (has(run, "pyre") ? 1 : 0), true);
    if (e.hp > 0) tickStatus(e.st);
  }
}

function endTurn(run: Run, waited: boolean): void {
  const p = run.player;
  if (run.phase === "play") {
    if (waited && has(run, "patience") && !run.enemies.some((e) => e.alert && run.visible[e.pos])) heal(run, 1);
    if (run.ambush > 0) run.ambush -= 1;
    else enemiesTurn(run);
  }
  if (run.phase === "play") {
    if (p.st.burning > 0) hurtPlayer(run, 1, "burning");
    if (p.st.poisoned > 0 && run.phase === "play") hurtPlayer(run, 1, "poisoned");
    tickStatus(p.st);
  }
  run.turn += 1;
  if (run.phase !== "dead") look(run);
}

function choose(run: Run, i: number): boolean {
  const p = run.player;
  if (run.phase === "reward") {
    if (i >= 0) {
      const id = run.offer[i];
      if (!id) return false;
      addRelic(run, id);
    } else {
      heal(run, 3);
    }
    run.phase = "play";
    nextFloor(run);
    return true;
  }
  if (run.phase === "shrine") {
    const id = run.offer[0];
    if (i >= 0 && id) {
      // A trade: a relic for some of your health, for good.
      p.maxHp = Math.max(3, p.maxHp - 3);
      p.hp = Math.min(p.hp, p.maxHp);
      addRelic(run, id);
      run.tiles[p.pos] = "floor";
    }
    run.offer = [];
    run.phase = "play";
    return true;
  }
  if (run.phase === "shop" && run.shop) {
    if (i < 0) {
      run.phase = "play";
      return true;
    }
    const offer = run.shop[i];
    if (!offer || offer.sold || p.gold < offer.price) return false;
    const { ware } = offer;
    if (ware.type === "heal") {
      if (p.hp >= p.maxHp) return false;
      heal(run, 6);
    } else if (ware.type === "relic") {
      addRelic(run, ware.id);
    } else if (ware.item.slot === "consumable") {
      const slot = p.items.indexOf(null);
      if (slot < 0) return false;
      p.items[slot] = ware.item.id;
    } else {
      equip(run, ware.item);
    }
    p.gold -= offer.price;
    offer.sold = true;
    return true;
  }
  return false;
}

/**
 * Advance the run by one player action. Returns false when the action did
 * nothing (walking into a wall, an empty slot) — no turn passes then.
 */
export function act(run: Run, action: Action): boolean {
  if (action.t === "pick") return choose(run, action.i);
  if (run.phase !== "play") return false;
  const depth = run.depth;
  let done: boolean;
  if (action.t === "move") done = action.d >= 0 && action.d < 4 && moveOrAttack(run, action.d);
  else if (action.t === "use") done = consumeItem(run, action.slot);
  else {
    run.player.loaded = true;
    done = true;
  }
  if (!done) return false;
  run.actions += 1;
  // Arriving on a new floor is a fresh start: the old floor's enemies are gone.
  if (run.depth === depth) endTurn(run, action.t === "wait");
  return true;
}

// ----------------------------------------------------------------- intent

/**
 * Cells enemies will hit, so the player can read the next turn: 1 = on the
 * coming enemy turn, 2 = the one after. Only enemies in view count.
 */
export function threats(run: Run): Map<number, number> {
  const out = new Map<number, number>();
  const mark = (cell: number, when: number) => {
    if (cell < 0 || !walkable(run.tiles[cell])) return;
    const cur = out.get(cell);
    if (cur == null || when < cur) out.set(cell, when);
  };
  for (const e of run.enemies) {
    if (!run.visible[e.pos]) continue;
    if (e.plan) {
      for (const c of e.plan.cells) mark(c, e.plan.in);
      continue;
    }
    if (!e.alert || !actsOn(e, run.turn) || ENEMIES[e.kind].dmg === 0) continue;
    if (e.kind === "bomber" || e.kind === "sentry") continue;
    const reach = [0, 1, 2, 3].map((d) => step(e.pos, d));
    if (e.kind === "archer") {
      for (let d = 0; d < 4; d += 1) {
        let pos = step(e.pos, d);
        for (let i = 0; i < 5 && pos >= 0 && walkable(run.tiles[pos]) && run.tiles[pos] !== "grass"; i += 1) {
          if (i > 0) mark(pos, 1);
          if (enemyAt(run, pos) || chestAt(run, pos)) break;
          pos = step(pos, d);
        }
      }
      continue;
    }
    for (const c of reach) mark(c, 1);
    if (e.kind === "swarmer" || e.elite === "fast") {
      for (const c of reach) {
        if (!freeCell(run, c) && c !== run.player.pos) continue;
        for (let d = 0; d < 4; d += 1) mark(step(c, d), 1);
      }
    }
  }
  return out;
}
