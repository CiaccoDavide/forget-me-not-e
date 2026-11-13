/**
 * Inkstrike (#180): the game's content as data — stats, brick kinds,
 * bosses, skills, items and relics. Rules live in `engine.ts`; names and
 * descriptions are i18n keys under `relax.strike.*`.
 */

export type BrickKind =
  | "plain"
  | "armored"
  | "shooter"
  | "thorn"
  | "mender"
  | "splitter"
  | "bomb"
  | "magnet"
  | "booster"
  | "phase"
  | "mover"
  | "spawner"
  | "gold"
  | "shard"
  | "wall"
  | "boss";

export type BossKind = "bastion" | "hive" | "storm";
export const BOSSES: BossKind[] = ["bastion", "hive", "storm"];
export const BOSS_EVERY = 5;

export type BrickDef = {
  hp: number;
  gold: number;
  /** Share of a room's difficulty budget. */
  cost: number;
  /** First room it may appear in (0 = never placed by the generator). */
  from: number;
  /** Most mirrored pairs of this kind in one room (0 = no limit). */
  maxPairs: number;
};

export const BRICKS: Record<BrickKind, BrickDef> = {
  plain: { hp: 2, gold: 0.5, cost: 1, from: 1, maxPairs: 0 },
  gold: { hp: 2, gold: 3, cost: 1, from: 1, maxPairs: 2 },
  armored: { hp: 3, gold: 1, cost: 2, from: 2, maxPairs: 0 },
  shooter: { hp: 2, gold: 1, cost: 3, from: 2, maxPairs: 3 },
  thorn: { hp: 2, gold: 1, cost: 2, from: 3, maxPairs: 4 },
  splitter: { hp: 3, gold: 1, cost: 2, from: 3, maxPairs: 0 },
  bomb: { hp: 2, gold: 1, cost: 2, from: 4, maxPairs: 3 },
  booster: { hp: 2, gold: 1, cost: 2, from: 4, maxPairs: 2 },
  mender: { hp: 2, gold: 1.5, cost: 3, from: 5, maxPairs: 2 },
  magnet: { hp: 3, gold: 1.5, cost: 3, from: 6, maxPairs: 1 },
  mover: { hp: 2, gold: 1, cost: 2, from: 6, maxPairs: 1 },
  phase: { hp: 3, gold: 1.5, cost: 3, from: 7, maxPairs: 2 },
  spawner: { hp: 3, gold: 2, cost: 4, from: 8, maxPairs: 1 },
  shard: { hp: 1, gold: 0, cost: 0, from: 0, maxPairs: 0 },
  wall: { hp: 1, gold: 0, cost: 0, from: 0, maxPairs: 0 },
  boss: { hp: 26, gold: 15, cost: 0, from: 0, maxPairs: 0 },
};

/** Kinds the generator may place, in the order they are introduced. */
export const ROOM_KINDS: BrickKind[] = (Object.keys(BRICKS) as BrickKind[]).filter((k) => BRICKS[k].from > 0);

/** Enemy health grows every room, without a cap. */
export function hpScale(room: number): number {
  return 1 + 0.3 * (room - 1);
}
/** Difficulty budget of a room; rises every room. */
export function roomBudget(room: number): number {
  return 14 + 5 * room;
}
export const shotDamage = (room: number): number => 1 + Math.floor(room / 6);
export const abyssDamage = (room: number): number => 2 + Math.floor(room / 15);

export type StatId = "hp" | "power" | "focus" | "luck";
export const STATS: StatId[] = ["hp", "power", "focus", "luck"];

export type SkillId = "volley" | "burst" | "arc" | "aura" | "hex" | "turret" | "ward" | "dash" | "charge" | "swarm";
export type Trigger = "deflect" | "hit" | "wall" | "kill" | "hurt" | "timer";
export const SKILLS: Record<SkillId, { trigger: Trigger; cd: number }> = {
  /** Deflect: three bullets along the new heading. */
  volley: { trigger: "deflect", cd: 0.6 },
  /** Every fifth brick hit explodes. */
  burst: { trigger: "hit", cd: 0 },
  /** A hit arcs lightning to nearby bricks. */
  arc: { trigger: "hit", cd: 1.2 },
  /** Burning aura around the ball. */
  aura: { trigger: "timer", cd: 0.8 },
  /** Hits make the brick brittle. */
  hex: { trigger: "hit", cd: 0 },
  /** Fires at the nearest brick by itself. */
  turret: { trigger: "timer", cd: 3.5 },
  /** Being hurt raises a shield and clears nearby shots. */
  ward: { trigger: "hurt", cd: 8 },
  /** Deflect: pierce through bricks for a moment. */
  dash: { trigger: "deflect", cd: 2.5 },
  /** Wall bounce: the next hit is doubled. */
  charge: { trigger: "wall", cd: 3 },
  /** A kill releases homing sparks. */
  swarm: { trigger: "kill", cd: 0.5 },
};
export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];

export type ItemId =
  | "powder"
  | "prism"
  | "tinder"
  | "conductor"
  | "heavy"
  | "feather"
  | "plating"
  | "lens"
  | "coin"
  | "spikes";
export const ITEM_IDS: ItemId[] = ["powder", "prism", "tinder", "conductor", "heavy", "feather", "plating", "lens", "coin", "spikes"];

export type RelicId =
  | "overload"
  | "echo"
  | "vampire"
  | "secondwind"
  | "abysswalker"
  | "chain"
  | "momentum"
  | "bounty"
  | "static"
  | "glass";
export const RELIC_IDS: RelicId[] = ["overload", "echo", "vampire", "secondwind", "abysswalker", "chain", "momentum", "bounty", "static", "glass"];

export type SlotKind = "skills" | "items" | "relics";
export type Slots = Record<SlotKind, number>;
export const BASE_SLOTS: Slots = { skills: 3, items: 2, relics: 3 };
export const MAX_SLOTS: Slots = { skills: 6, items: 5, relics: 6 };
/** The slot each beaten boss opens, in turn. */
const SLOT_TURNS: SlotKind[] = ["skills", "relics", "items"];
const EXTRA_SLOTS = SLOT_TURNS.reduce((n, k) => n + MAX_SLOTS[k] - BASE_SLOTS[k], 0);

/** Which slot the n-th boss (1-based) opens, or null once all are open. */
export function slotOpenedBy(boss: number): SlotKind | null {
  return boss >= 1 && boss <= EXTRA_SLOTS ? SLOT_TURNS[(boss - 1) % SLOT_TURNS.length]! : null;
}

/** Loadout slots for a ball whose deepest cleared room is `bestRoom`: one more per boss beaten. */
export function slotsFor(bestRoom: number): Slots {
  const out = { ...BASE_SLOTS };
  const bosses = Math.floor(Math.max(0, bestRoom) / BOSS_EVERY);
  for (let b = 1; b <= bosses; b += 1) {
    const kind = slotOpenedBy(b);
    if (kind) out[kind] += 1;
  }
  return out;
}

/** The boss room that opens the next slot, or null when every slot is open. */
export function nextSlotRoom(bestRoom: number): number | null {
  const next = Math.floor(Math.max(0, bestRoom) / BOSS_EVERY) + 1;
  return slotOpenedBy(next) ? next * BOSS_EVERY : null;
}

export type Loadout = {
  skills: SkillId[];
  items: ItemId[];
  relics: RelicId[];
  /** Stat upgrades bought so far. */
  levels: Record<StatId, number>;
};

export type Derived = {
  maxHp: number;
  power: number;
  speed: number;
  focusMax: number;
  /** Focus charges regained per second. */
  focusRegen: number;
  /** Chance of a hit dealing double damage. */
  crit: number;
  goldMul: number;
};

export const BASE_SPEED = 300;

export function derive(l: Loadout): Derived {
  const has = (i: ItemId) => l.items.includes(i);
  const glass = l.relics.includes("glass");
  return {
    maxHp: Math.max(3, 10 + 2 * l.levels.hp + (has("plating") ? 4 : 0) - (glass ? 4 : 0)),
    power: 2 + l.levels.power + (has("heavy") ? 1 : 0) + (glass ? 2 : 0),
    speed: BASE_SPEED * (has("heavy") ? 0.9 : 1),
    focusMax: 3 + l.levels.focus + (has("feather") ? 1 : 0),
    focusRegen: 0.4 * (has("feather") ? 1.5 : 1) * (1 + 0.1 * l.levels.focus),
    crit: Math.min(0.5, 0.06 * l.levels.luck),
    goldMul: 1 + 0.1 * l.levels.luck + (has("coin") ? 0.4 : 0),
  };
}

export function starterLoadout(): Loadout {
  return { skills: ["volley"], items: [], relics: [], levels: { hp: 0, power: 0, focus: 0, luck: 0 } };
}
