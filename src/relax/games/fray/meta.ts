/**
 * Inkfray (#181): what outlives a room. The profile (ink, the skill tree,
 * the armory of found weapons, records) is kept for good; the run (room,
 * health, boons) is kept until the hero falls. Both are saved in the vault
 * through the Relax state.
 */
import { pick, rand, type HasRng } from "./arena";
import {
  BLADE_IDS,
  BOON_IDS,
  QUILL_IDS,
  SPELL_IDS,
  TREE,
  UNIQUE_BOONS,
  derive,
  emptyRanks,
  skillInfo,
  skillPrice,
  starterLoadout,
  type BladeId,
  type BoonId,
  type Boons,
  type Build,
  type Loadout,
  type QuillId,
  type Ranks,
  type SkillId,
  type SpellId,
} from "./content";
import type { World } from "./engine";

export type Slot = keyof Loadout;
export const SLOTS: readonly Slot[] = ["blade", "quill", "spell"];
const SLOT_IDS: { [S in Slot]: readonly Loadout[S][] } = { blade: BLADE_IDS, quill: QUILL_IDS, spell: SPELL_IDS };

export type Profile = {
  ink: number;
  ranks: Ranks;
  /** Weapons and spells found so far; any of them can start a run. */
  armory: { blade: BladeId[]; quill: QuillId[]; spell: SpellId[] };
  loadout: Loadout;
  bestRoom: number;
  runs: number;
  /** Attack without being asked (always on with touch). */
  auto: boolean;
};

export type Run = {
  seed: number;
  /** The room to play next. */
  room: number;
  hp: number;
  boons: Boons;
  loadout: Loadout;
  revived: boolean;
  /** A room was cleared and its reward has not been picked yet. */
  owed: boolean;
  /** Ink gathered in this run, for the summary; it is already in the profile. */
  ink: number;
};

export function newProfile(): Profile {
  const loadout = starterLoadout();
  return {
    ink: 0,
    ranks: emptyRanks(),
    armory: { blade: [loadout.blade], quill: [loadout.quill], spell: [loadout.spell] },
    loadout,
    bestRoom: 0,
    runs: 0,
    auto: false,
  };
}

const count = (v: unknown): number => (Number.isFinite(v) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
const known = <T extends string>(list: unknown, allowed: readonly T[]): T[] => (Array.isArray(list) ? allowed.filter((id) => list.includes(id)) : []);

function readLoadout(raw: unknown, have: Profile["armory"], fallback: Loadout): Loadout {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<Slot, unknown>>;
  return {
    blade: have.blade.includes(r.blade as BladeId) ? (r.blade as BladeId) : fallback.blade,
    quill: have.quill.includes(r.quill as QuillId) ? (r.quill as QuillId) : fallback.quill,
    spell: have.spell.includes(r.spell as SpellId) ? (r.spell as SpellId) : fallback.spell,
  };
}

/** Tolerant read of a saved profile: anything malformed falls back cleanly. */
export function normalizeProfile(raw: unknown): Profile {
  const base = newProfile();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as { [K in keyof Profile]?: unknown };
  const savedRanks = (r.ranks && typeof r.ranks === "object" ? r.ranks : {}) as Record<string, unknown>;
  // Ranks are read path by path, so a gap in a path ends it there.
  for (const path of Object.values(TREE)) {
    for (const [id, max] of path) {
      base.ranks[id] = Math.min(max, count(savedRanks[id]));
      if (base.ranks[id] === 0) break;
    }
  }
  const a = (r.armory && typeof r.armory === "object" ? r.armory : {}) as Partial<Record<Slot, unknown>>;
  const armory = { blade: known(a.blade, BLADE_IDS), quill: known(a.quill, QUILL_IDS), spell: known(a.spell, SPELL_IDS) };
  for (const slot of SLOTS) if (!(armory[slot] as string[]).includes(base.loadout[slot])) (armory[slot] as string[]).unshift(base.loadout[slot]);
  return {
    ink: count(r.ink),
    ranks: base.ranks,
    armory,
    loadout: readLoadout(r.loadout, armory, base.loadout),
    bestRoom: count(r.bestRoom),
    runs: count(r.runs),
    auto: r.auto === true,
  };
}

/** A saved run, or null when there is none worth resuming. */
export function normalizeRun(raw: unknown, profile: Profile): Run | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { [K in keyof Run]?: unknown };
  if (!Number.isFinite(r.seed) || count(r.room) < 1 || count(r.hp) < 1) return null;
  const boons: Boons = {};
  const saved = (r.boons && typeof r.boons === "object" ? r.boons : {}) as Record<string, unknown>;
  for (const id of BOON_IDS) {
    const n = count(saved[id]);
    if (n > 0) boons[id] = UNIQUE_BOONS.includes(id) ? 1 : n;
  }
  return {
    seed: Number(r.seed) >>> 0,
    room: count(r.room),
    hp: count(r.hp),
    boons,
    loadout: readLoadout(r.loadout, profile.armory, profile.loadout),
    revived: r.revived === true,
    owed: r.owed === true && count(r.room) > 1,
    ink: count(r.ink),
  };
}

// ---- the skill tree

export type LearnState = "ok" | "mastered" | "locked" | "poor";

export function learnState(profile: Profile, id: SkillId): LearnState {
  const { path, tier, max } = skillInfo(id);
  if (profile.ranks[id] >= max) return "mastered";
  if (tier > 0 && profile.ranks[TREE[path][tier - 1]![0]] === 0) return "locked";
  return profile.ink >= skillPrice(id, profile.ranks[id]) ? "ok" : "poor";
}

/** Spend ink on the next rank of a skill. */
export function learn(profile: Profile, id: SkillId): boolean {
  if (learnState(profile, id) !== "ok") return false;
  profile.ink -= skillPrice(id, profile.ranks[id]);
  profile.ranks[id] += 1;
  return true;
}

export function equip<S extends Slot>(profile: Profile, slot: S, id: Loadout[S]): boolean {
  if (!(profile.armory[slot] as string[]).includes(id)) return false;
  profile.loadout[slot] = id;
  return true;
}

// ---- runs and rewards

export function buildOf(profile: Profile, run: Pick<Run, "loadout" | "boons">): Build {
  return { loadout: run.loadout, ranks: profile.ranks, boons: run.boons };
}

export function newRun(profile: Profile, seed: number): Run {
  const loadout = { ...profile.loadout };
  return { seed: seed >>> 0, room: 1, hp: derive({ loadout, ranks: profile.ranks, boons: {} }).maxHp, boons: {}, loadout, revived: false, owed: false, ink: 0 };
}

export type Reward =
  | { kind: "boon"; id: BoonId }
  | { kind: "blade"; id: BladeId }
  | { kind: "quill"; id: QuillId }
  | { kind: "spell"; id: SpellId };

/** Three rewards after a room: sometimes a new weapon, a rest when hurt, and boons. */
export function rollRewards(profile: Profile, run: Run): Reward[] {
  const o: HasRng = { rng: (run.seed ^ Math.imul(run.room, 0x85ebca6b)) >>> 0 };
  const out: Reward[] = [];
  const missing: Reward[] = SLOTS.flatMap((slot) =>
    (SLOT_IDS[slot] as readonly string[]).filter((id) => !(profile.armory[slot] as string[]).includes(id)).map((id) => ({ kind: slot, id }) as Reward),
  );
  if (missing.length > 0 && rand(o) < 0.45) out.push(pick(o, missing));
  const hurt = run.hp <= derive(buildOf(profile, run)).maxHp / 2;
  const pool = BOON_IDS.filter((id) => id !== "rest" && !(UNIQUE_BOONS.includes(id) && (run.boons[id] ?? 0) > 0));
  while (out.length < (hurt ? 2 : 3)) {
    const id = pick(o, pool);
    pool.splice(pool.indexOf(id), 1);
    out.push({ kind: "boon", id });
  }
  if (hurt) out.push({ kind: "boon", id: "rest" });
  return out;
}

/** Take a reward. A weapon is unlocked for good and carried from now on. */
export function takeReward(profile: Profile, run: Run, reward: Reward): void {
  const before = derive(buildOf(profile, run)).maxHp;
  run.owed = false;
  if (reward.kind === "boon") {
    if (reward.id === "rest") run.hp += 3;
    else run.boons[reward.id] = (run.boons[reward.id] ?? 0) + 1;
  } else {
    const have = profile.armory[reward.kind] as string[];
    if (!have.includes(reward.id)) have.push(reward.id);
    (run.loadout as Record<Slot, string>)[reward.kind] = reward.id;
  }
  const after = derive(buildOf(profile, run)).maxHp;
  run.hp = Math.max(1, Math.min(after, run.hp + Math.max(0, after - before)));
}

/** A room was cleared: bank its ink and move the run on. */
export function clearRoom(profile: Profile, run: Run, w: World): void {
  profile.ink += w.ink;
  profile.bestRoom = Math.max(profile.bestRoom, run.room);
  run.ink += w.ink;
  run.hp = w.hero.hp;
  run.revived = w.revived;
  run.room += 1;
  run.owed = true;
}

/** The hero fell: the ink of the last room is still kept. */
export function endRun(profile: Profile, run: Run, w: World): void {
  profile.ink += w.ink;
  profile.runs += 1;
  run.ink += w.ink;
}

