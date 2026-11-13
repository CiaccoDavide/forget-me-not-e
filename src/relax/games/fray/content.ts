/**
 * Inkfray (#181): the data. Blades, quills and spells; the permanent skill
 * tree; run boons; enemies. `derive` turns a build into the numbers the
 * engine plays with.
 */

// ---- weapons

export const BLADES = {
  /** Fast and short. */
  knife: { dmg: 5, cd: 0.22, range: 46, arc: 1.6, push: 60, stun: 0 },
  /** The all-rounder: a wide sweep. */
  saber: { dmg: 9, cd: 0.42, range: 62, arc: 2.6, push: 120, stun: 0 },
  /** Slow, heavy, and it stuns. */
  maul: { dmg: 22, cd: 0.95, range: 58, arc: 1.9, push: 260, stun: 0.6 },
  /** A full circle around the hero. */
  scythe: { dmg: 11, cd: 0.6, range: 70, arc: Math.PI * 2, push: 90, stun: 0 },
} as const;
export type BladeId = keyof typeof BLADES;
export const BLADE_IDS = Object.keys(BLADES) as BladeId[];

export const QUILLS = {
  dart: { dmg: 4, cd: 0.26, speed: 420, count: 1, spread: 0, pierce: 0, bounce: 0 },
  /** Three at once, in a fan. */
  fan: { dmg: 3, cd: 0.42, speed: 380, count: 3, spread: 0.2, pierce: 0, bounce: 0 },
  /** Slow to fire; goes through a line of enemies. */
  lance: { dmg: 11, cd: 0.7, speed: 560, count: 1, spread: 0, pierce: 3, bounce: 0 },
  /** Bounces off the walls. */
  skipper: { dmg: 5, cd: 0.4, speed: 340, count: 1, spread: 0, pierce: 0, bounce: 3 },
} as const;
export type QuillId = keyof typeof QUILLS;
export const QUILL_IDS = Object.keys(QUILLS) as QuillId[];

export type StatusId = "burn" | "chill" | "shock";

export const SPELLS = {
  /** A ball of fire that bursts where it lands and sets things burning. */
  ember: { cost: 30, cd: 0.5, dmg: 14, status: "burn" },
  /** A ring of frost around the hero; it also wipes bullets. */
  frost: { cost: 35, cd: 0.8, dmg: 8, status: "chill" },
  /** Lightning that jumps from enemy to enemy. */
  spark: { cost: 30, cd: 0.6, dmg: 10, status: "shock" },
  /** A well that drags enemies together and grinds them. */
  rift: { cost: 40, cd: 1.2, dmg: 3, status: "mark" },
} as const satisfies Record<string, { cost: number; cd: number; dmg: number; status: StatusId | "mark" }>;
export type SpellId = keyof typeof SPELLS;
export const SPELL_IDS = Object.keys(SPELLS) as SpellId[];

export type Loadout = { blade: BladeId; quill: QuillId; spell: SpellId };
export const starterLoadout = (): Loadout => ({ blade: "saber", quill: "dart", spell: "ember" });

// ---- the permanent skill tree: four paths, bought in order

export const PATHS = ["blade", "quill", "rune", "vigor"] as const;
export type PathId = (typeof PATHS)[number];

/** Each path in buying order, with the top rank of every skill. */
export const TREE = {
  blade: [
    ["edge", 3],
    ["reach", 2],
    ["rupture", 2],
    ["siphon", 2],
    ["shatter", 2],
    ["whirl", 1],
  ],
  quill: [
    ["sharp", 3],
    ["haste", 2],
    ["pierce", 2],
    ["deepmark", 1],
    ["conductor", 2],
    ["volley", 1],
  ],
  rune: [
    ["lore", 3],
    ["well", 2],
    ["wildfire", 2],
    ["spellblade", 1],
    ["overload", 2],
    ["echo", 1],
  ],
  vigor: [
    ["vigor", 3],
    ["fleet", 2],
    ["blink", 2],
    ["afterimage", 1],
    ["greed", 2],
    ["secondwind", 1],
  ],
} as const;
export type SkillId = (typeof TREE)[PathId][number][0];
export const SKILL_IDS = PATHS.flatMap((p) => TREE[p].map(([id]) => id)) as SkillId[];
export type Ranks = Record<SkillId, number>;

export function emptyRanks(): Ranks {
  const out = {} as Ranks;
  for (const id of SKILL_IDS) out[id] = 0;
  return out;
}
export function fullRanks(): Ranks {
  const out = {} as Ranks;
  for (const p of PATHS) for (const [id, max] of TREE[p]) out[id] = max;
  return out;
}

/** Where a skill sits: its path, its place in the path, and its top rank. */
export function skillInfo(id: SkillId): { path: PathId; tier: number; max: number } {
  for (const path of PATHS) {
    const tier = TREE[path].findIndex(([s]) => s === id);
    if (tier >= 0) return { path, tier, max: TREE[path][tier]![1] };
  }
  throw new Error(`unknown skill ${id}`);
}

/** Ink for the next rank: deeper skills and higher ranks cost more. */
export function skillPrice(id: SkillId, rank: number): number {
  return (30 + 20 * skillInfo(id).tier) * (rank + 1);
}

// ---- boons: picked after a room, they last for the run

export const BOON_IDS = [
  "might",
  "swift",
  "heart",
  "rest",
  "fork",
  "giant",
  "flow",
  "keen",
  "thorns",
  "burnblade",
  "frostquill",
  "stormcall",
  "orbit",
  "magnet",
] as const;
export type BoonId = (typeof BOON_IDS)[number];
/** Taken once: they switch something on rather than stack. */
export const UNIQUE_BOONS: readonly BoonId[] = ["burnblade", "frostquill", "stormcall"];
export type Boons = Partial<Record<BoonId, number>>;

// ---- enemies

export const ENEMIES = {
  /** Walks at the hero. */
  blot: { r: 10, hp: 14, speed: 84, ink: 2, cost: 1, from: 1 },
  /** Small, quick, comes in packs. */
  mite: { r: 6, hp: 5, speed: 128, ink: 1, cost: 0.5, from: 1 },
  /** Keeps its distance and shoots. */
  spitter: { r: 10, hp: 12, speed: 70, ink: 3, cost: 2, from: 2 },
  /** Winds up, then dashes in a straight line. */
  charger: { r: 11, hp: 22, speed: 52, ink: 4, cost: 2.5, from: 3 },
  /** Runs in and blows up. */
  bomber: { r: 9, hp: 10, speed: 140, ink: 3, cost: 1.5, from: 4 },
  /** Drifts and fires rings of bullets. */
  bloom: { r: 13, hp: 26, speed: 24, ink: 5, cost: 3, from: 4 },
  /** Slow and tough; fires three at a time. */
  bulwark: { r: 14, hp: 40, speed: 40, ink: 6, cost: 4, from: 6 },
  boss: { r: 26, hp: 380, speed: 34, ink: 40, cost: 0, from: 99 },
} as const;
export type EnemyKind = keyof typeof ENEMIES;

export const BOSS_EVERY = 5;
export const BOSSES = ["scribe", "maw", "oracle"] as const;
export type BossId = (typeof BOSSES)[number];
export type Pattern = "ring" | "spiral" | "fan" | "charge" | "summon" | "blink";
export const BOSS_PATTERNS: Record<BossId, readonly Pattern[]> = {
  scribe: ["ring", "fan", "spiral"],
  maw: ["charge", "summon", "ring", "charge"],
  oracle: ["blink", "fan", "ring", "blink", "spiral"],
};
export const isBossRoom = (room: number): boolean => room % BOSS_EVERY === 0;
export const bossOf = (room: number): BossId => BOSSES[(room / BOSS_EVERY - 1) % BOSSES.length]!;

/** Enemies toughen with every room. */
export const enemyScale = (room: number): number => Math.pow(1.17, room - 1);
export const bulletScale = (room: number): number => Math.min(2, 1 + 0.05 * (room - 1));
/** …and get a little quicker on their feet. */
export const paceScale = (room: number): number => Math.min(1.4, 1 + 0.03 * (room - 1));

// ---- a build and its numbers

export type Build = { loadout: Loadout; ranks: Ranks; boons: Boons };

export type Stats = {
  maxHp: number;
  speed: number;
  dashCd: number;
  crit: number;
  inkMult: number;
  bladeDmg: number;
  bladeCd: number;
  bladeRange: number;
  bladeArc: number;
  quillDmg: number;
  quillCd: number;
  quillCount: number;
  quillPierce: number;
  /** Multiplies spell, status and overload damage. */
  spellMult: number;
  spellCd: number;
  maxMana: number;
  manaRegen: number;
  markCap: number;
  /** Extra damage from everything, per mark on the target. */
  markAmp: number;
};

export const BASE_HP = 6;
export const BASE_SPEED = 165;

export function derive(build: Build): Stats {
  const r = build.ranks;
  const b = (id: BoonId): number => build.boons[id] ?? 0;
  const blade = BLADES[build.loadout.blade];
  const quill = QUILLS[build.loadout.quill];
  const all = 1 + 0.2 * b("might");
  const cd = Math.pow(0.88, b("swift"));
  return {
    maxHp: BASE_HP + r.vigor + b("heart"),
    speed: BASE_SPEED * (1 + 0.06 * r.fleet),
    dashCd: 1.1 * (1 - 0.15 * r.blink),
    crit: Math.min(0.75, 0.05 + 0.1 * b("keen")),
    inkMult: 1 + 0.2 * r.greed + 0.3 * b("magnet"),
    bladeDmg: blade.dmg * (1 + 0.15 * r.edge) * all,
    bladeCd: blade.cd * cd,
    bladeRange: blade.range * (1 + 0.12 * r.reach) * (1 + 0.2 * b("giant")),
    bladeArc: blade.arc,
    quillDmg: quill.dmg * (1 + 0.15 * r.sharp) * all,
    quillCd: quill.cd * cd * (1 - 0.1 * r.haste),
    quillCount: quill.count + b("fork"),
    quillPierce: quill.pierce + r.pierce,
    spellMult: (1 + 0.15 * r.lore) * all,
    spellCd: SPELLS[build.loadout.spell].cd * cd,
    maxMana: 100 + 20 * r.well,
    manaRegen: (9 + 3 * r.well) * (1 + 0.5 * b("flow")),
    markCap: r.deepmark > 0 ? 5 : 3,
    markAmp: r.deepmark > 0 ? 0.06 : 0,
  };
}
