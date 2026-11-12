/**
 * Inkdelve (#179): the game's content as data — enemies, gear, consumables,
 * relics, starting kits. Rules that use these live in `engine.ts`.
 * Names and descriptions are i18n keys under `relax.delve.*`.
 */

export type WeaponId = "sword" | "dagger" | "spear" | "axe" | "bow" | "hammer";
export type ArmourId = "cloth" | "leather" | "chain" | "spiked";
export type CharmId = "none" | "ember" | "frost" | "vigor" | "sight";
export type ConsumableId = "draught" | "blink" | "smoke" | "fire" | "frost" | "map";

export type EnemyKind =
  | "husk"
  | "swarmer"
  | "slime"
  | "archer"
  | "charger"
  | "bomber"
  | "shield"
  | "healer"
  | "burrower"
  | "sentry"
  | "mimic"
  | "tide"
  | "brood";

export type EnemyDef = {
  hp: number;
  dmg: number;
  /** Share of a floor's difficulty budget; 0 = never placed by budget. */
  cost: number;
  /** First depth it may appear at. */
  minDepth: number;
  gold: number;
  boss?: boolean;
};

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  husk: { hp: 3, dmg: 1, cost: 1, minDepth: 1, gold: 2 },
  swarmer: { hp: 1, dmg: 1, cost: 1, minDepth: 1, gold: 1 },
  slime: { hp: 4, dmg: 1, cost: 2, minDepth: 1, gold: 3 },
  archer: { hp: 2, dmg: 1, cost: 2, minDepth: 2, gold: 3 },
  charger: { hp: 4, dmg: 2, cost: 2, minDepth: 2, gold: 3 },
  bomber: { hp: 2, dmg: 3, cost: 2, minDepth: 3, gold: 3 },
  shield: { hp: 5, dmg: 2, cost: 3, minDepth: 3, gold: 4 },
  healer: { hp: 3, dmg: 0, cost: 2, minDepth: 5, gold: 4 },
  burrower: { hp: 4, dmg: 2, cost: 3, minDepth: 5, gold: 4 },
  sentry: { hp: 5, dmg: 2, cost: 3, minDepth: 5, gold: 4 },
  mimic: { hp: 5, dmg: 2, cost: 0, minDepth: 3, gold: 8 },
  tide: { hp: 22, dmg: 2, cost: 0, minDepth: 4, gold: 25, boss: true },
  brood: { hp: 18, dmg: 2, cost: 0, minDepth: 8, gold: 40, boss: true },
};

export const BUDGET_KINDS: EnemyKind[] = (Object.keys(ENEMIES) as EnemyKind[]).filter(
  (k) => ENEMIES[k].cost > 0,
);

/** Difficulty budget for a floor (bosses floors use their own layout). */
export function floorBudget(depth: number): number {
  return 2 + 2 * depth;
}

export const BOSS_AT: Record<number, EnemyKind> = { 4: "tide", 8: "brood" };
export const LAST_FLOOR = 8;

/** Base damage; the attack pattern of each weapon is in `engine.ts`. */
export const WEAPONS: Record<WeaponId, { dmg: number }> = {
  sword: { dmg: 3 },
  dagger: { dmg: 2 },
  spear: { dmg: 2 },
  axe: { dmg: 2 },
  bow: { dmg: 2 },
  hammer: { dmg: 2 },
};
export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];
export const ARMOUR_IDS: ArmourId[] = ["cloth", "leather", "chain", "spiked"];
export const CHARM_IDS: CharmId[] = ["none", "ember", "frost", "vigor", "sight"];
export const CONSUMABLE_IDS: ConsumableId[] = ["draught", "blink", "smoke", "fire", "frost", "map"];

export type RelicId =
  | "patience"
  | "opener"
  | "shove"
  | "thorns"
  | "leech"
  | "goldlust"
  | "sturdy"
  | "ambush"
  | "embers"
  | "frostbite"
  | "pyre"
  | "stoneskin"
  | "scavenger"
  | "cartographer"
  | "momentum"
  | "executioner"
  | "secondwind"
  | "haggler"
  | "alchemist"
  | "backstab"
  | "medic"
  | "stunning"
  | "evasion"
  | "banker"
  | "glass"
  | "waterborne";

/** `unlock`: milestone that adds the relic to the pool (meta-progression). */
export const RELICS: { id: RelicId; unlock?: Milestone }[] = [
  { id: "patience" },
  { id: "opener" },
  { id: "shove" },
  { id: "thorns" },
  { id: "leech" },
  { id: "goldlust" },
  { id: "sturdy" },
  { id: "ambush" },
  { id: "embers" },
  { id: "frostbite" },
  { id: "pyre" },
  { id: "stoneskin" },
  { id: "scavenger" },
  { id: "cartographer" },
  { id: "momentum" },
  { id: "executioner" },
  { id: "haggler" },
  { id: "medic" },
  { id: "stunning" },
  { id: "banker" },
  { id: "backstab", unlock: "floor3" },
  { id: "evasion", unlock: "floor3" },
  { id: "alchemist", unlock: "boss1" },
  { id: "waterborne", unlock: "boss1" },
  { id: "glass", unlock: "floor6" },
  { id: "secondwind", unlock: "win" },
];

export type Milestone = "floor3" | "boss1" | "floor6" | "win";
export const MILESTONES: Milestone[] = ["floor3", "boss1", "floor6", "win"];

export type KitId = "wanderer" | "scout" | "bruiser" | "chemist";
export type Kit = {
  id: KitId;
  weapon: WeaponId;
  armour: ArmourId;
  items: (ConsumableId | null)[];
  unlock?: Milestone;
};
export const KITS: Kit[] = [
  { id: "wanderer", weapon: "sword", armour: "cloth", items: ["draught", null] },
  { id: "scout", weapon: "bow", armour: "cloth", items: ["blink", "draught"], unlock: "floor3" },
  { id: "bruiser", weapon: "hammer", armour: "leather", items: [null, null], unlock: "boss1" },
  { id: "chemist", weapon: "dagger", armour: "cloth", items: ["fire", "frost"], unlock: "floor6" },
];

/** Milestones reached by a run that got to `depth` (and maybe won). */
export function milestonesFor(depth: number, won: boolean): Milestone[] {
  const out: Milestone[] = [];
  if (depth >= 3) out.push("floor3");
  if (depth >= 5) out.push("boss1");
  if (depth >= 6) out.push("floor6");
  if (won) out.push("win");
  return out;
}

export function relicPool(unlocked: readonly Milestone[]): RelicId[] {
  return RELICS.filter((r) => !r.unlock || unlocked.includes(r.unlock)).map((r) => r.id);
}

export function availableKits(unlocked: readonly Milestone[]): Kit[] {
  return KITS.filter((k) => !k.unlock || unlocked.includes(k.unlock));
}

export type Item =
  | { slot: "weapon"; id: WeaponId }
  | { slot: "armour"; id: ArmourId }
  | { slot: "charm"; id: CharmId }
  | { slot: "consumable"; id: ConsumableId };

export const PRICES = { consumable: 12, gear: 22, relic: 35, heal: 10 } as const;
