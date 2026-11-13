/**
 * Inkstrike (#180): what persists between runs (the profile: collection,
 * loadout, stat upgrades, checkpoints) and the shop that turns a run's gold
 * into permanent things. Gold itself never leaves the run.
 */
import {
  BOSS_EVERY,
  ITEM_IDS,
  RELIC_IDS,
  SKILL_IDS,
  STATS,
  derive,
  slotsFor,
  starterLoadout,
  type ItemId,
  type Loadout,
  type RelicId,
  type SkillId,
  type StatId,
} from "./content";
import { pick, rand, type HasRng } from "./field";

export type Profile = {
  owned: { skills: SkillId[]; items: ItemId[]; relics: RelicId[] };
  loadout: Loadout;
  /** Highest room a run may start from (1, 6, 11, …). */
  checkpoint: number;
  bestRoom: number;
  runs: number;
};

export function newProfile(): Profile {
  const loadout = starterLoadout();
  return { owned: { skills: [...loadout.skills], items: [], relics: [] }, loadout, checkpoint: 1, bestRoom: 0, runs: 0 };
}

const uniq = <T>(list: unknown, allowed: readonly T[]): T[] =>
  Array.isArray(list) ? allowed.filter((id) => list.includes(id)) : [];

/** Tolerant read of a saved profile: anything malformed falls back cleanly. */
export function normalizeProfile(raw: unknown): Profile {
  const base = newProfile();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<Profile>;
  const owned = {
    skills: uniq(r.owned?.skills, SKILL_IDS),
    items: uniq(r.owned?.items, ITEM_IDS),
    relics: uniq(r.owned?.relics, RELIC_IDS),
  };
  if (!owned.skills.includes("volley")) owned.skills.unshift("volley");
  const count = (v: unknown) => (Number.isFinite(v) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
  const levels = { hp: 0, power: 0, focus: 0, luck: 0 };
  for (const s of STATS) levels[s] = count(r.loadout?.levels?.[s]);
  const equipped = <T>(list: unknown, have: readonly T[], max: number): T[] =>
    (Array.isArray(list) ? (list as T[]).filter((id, i, a) => have.includes(id) && a.indexOf(id) === i) : []).slice(0, max);
  const checkpoint = count(r.checkpoint);
  const bestRoom = count(r.bestRoom);
  // A loadout never holds more than the slots this ball has opened.
  const slots = slotsFor(bestRoom);
  return {
    owned,
    loadout: {
      skills: equipped(r.loadout?.skills, owned.skills, slots.skills),
      items: equipped(r.loadout?.items, owned.items, slots.items),
      relics: equipped(r.loadout?.relics, owned.relics, slots.relics),
      levels,
    },
    checkpoint: checkpoint >= 1 ? checkpoint - ((checkpoint - 1) % BOSS_EVERY) : 1,
    bestRoom,
    runs: count(r.runs),
  };
}

export type Slot = "skills" | "items" | "relics";

/** Equip or unequip something owned. False when the slots are full. */
export function toggleEquip(profile: Profile, slot: Slot, id: SkillId | ItemId | RelicId): boolean {
  const owned = profile.owned[slot] as string[];
  const worn = profile.loadout[slot] as string[];
  if (!owned.includes(id)) return false;
  const at = worn.indexOf(id);
  if (at >= 0) {
    worn.splice(at, 1);
    return true;
  }
  if (worn.length >= slotsFor(profile.bestRoom)[slot]) return false;
  worn.push(id);
  return true;
}

export type Offer =
  | { kind: "skill"; id: SkillId; price: number }
  | { kind: "item"; id: ItemId; price: number }
  | { kind: "relic"; id: RelicId; price: number }
  | { kind: "stat"; stat: StatId; price: number }
  | { kind: "mend"; price: number };

export const PRICES = { skill: 60, item: 50, relic: 80 } as const;
/** Each upgrade of a stat costs more than the last, without a cap. */
export const statPrice = (level: number): number => 30 + 20 * level;
export const mendPrice = (room: number): number => 10 + room;
export const MEND = 4;

/** Three offers after a room: something new, a stat upgrade, a mend. */
export function rollOffers(o: HasRng, profile: Profile, room: number): Offer[] {
  const offers: Offer[] = [];
  const missing: Offer[] = [
    ...SKILL_IDS.filter((id) => !profile.owned.skills.includes(id)).map((id): Offer => ({ kind: "skill", id, price: PRICES.skill })),
    ...ITEM_IDS.filter((id) => !profile.owned.items.includes(id)).map((id): Offer => ({ kind: "item", id, price: PRICES.item })),
    ...RELIC_IDS.filter((id) => !profile.owned.relics.includes(id)).map((id): Offer => ({ kind: "relic", id, price: PRICES.relic })),
  ];
  const stat = (): Offer => {
    const s = pick(o, STATS);
    return { kind: "stat", stat: s, price: statPrice(profile.loadout.levels[s]) };
  };
  offers.push(missing.length > 0 ? pick(o, missing) : stat());
  // Power is what keeps up with the rooms, so it is on offer more often.
  let second: Offer = rand(o) < 0.45 ? { kind: "stat", stat: "power", price: statPrice(profile.loadout.levels.power) } : stat();
  const first = offers[0]!;
  if (first.kind === "stat" && second.kind === "stat" && first.stat === second.stat) {
    const other = STATS.find((s) => s !== first.stat)!;
    second = { kind: "stat", stat: other, price: statPrice(profile.loadout.levels[other]) };
  }
  offers.push(second, { kind: "mend", price: mendPrice(room) });
  return offers;
}

/** What a run carries besides the profile; gold dies with the run. */
export type Purse = { gold: number; hp: number };

/** Buy an offer. Purchases go into the profile and so outlive the run. */
export function buy(profile: Profile, purse: Purse, offer: Offer): boolean {
  if (purse.gold < offer.price) return false;
  const before = derive(profile.loadout).maxHp;
  if (offer.kind === "mend") {
    if (purse.hp >= before) return false;
    purse.hp = Math.min(before, purse.hp + MEND);
  } else if (offer.kind === "stat") {
    profile.loadout.levels[offer.stat] += 1;
  } else {
    const slot: Slot = offer.kind === "skill" ? "skills" : offer.kind === "item" ? "items" : "relics";
    const owned = profile.owned[slot] as string[];
    if (owned.includes(offer.id)) return false;
    owned.push(offer.id);
    // New things are worn at once when there is room.
    toggleEquip(profile, slot, offer.id);
  }
  purse.gold -= offer.price;
  // More maximum health is health gained; less (glass ball) trims it.
  const after = derive(profile.loadout).maxHp;
  purse.hp = Math.max(1, Math.min(after, purse.hp + Math.max(0, after - before)));
  return true;
}

/** Clearing a boss room opens the next room as a starting point. Returns the loadout slot it opened, if any. */
export function reachCheckpoint(profile: Profile, clearedRoom: number): Slot | null {
  if (clearedRoom % BOSS_EVERY === 0) profile.checkpoint = Math.max(profile.checkpoint, clearedRoom + 1);
  const before = slotsFor(profile.bestRoom);
  profile.bestRoom = Math.max(profile.bestRoom, clearedRoom);
  const after = slotsFor(profile.bestRoom);
  // A boss beaten for the first time opens one more loadout slot.
  return (["skills", "items", "relics"] as const).find((k) => after[k] > before[k]) ?? null;
}

export function startRooms(profile: Profile): number[] {
  const out: number[] = [];
  for (let r = 1; r <= profile.checkpoint; r += BOSS_EVERY) out.push(r);
  return out;
}
