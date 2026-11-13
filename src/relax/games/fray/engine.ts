/**
 * Inkfray (#181): the rules of one room, in real time. Pure and seeded: the
 * same seed, build and inputs always play out the same way. The component
 * feeds `step` an `Input` sixty times a second and draws what it finds.
 *
 * Three attacks feed each other. Quill hits leave marks; a blade hit
 * consumes them. Spells leave burn, chill or shock; skills from the tree
 * turn those into bursts, shards and arcs. Chained effects carry a depth
 * and stop at `MAX_DEPTH`.
 */
import { DT, HERO_R, WALL, WORLD_H, WORLD_W, angleDiff, clamp, pick, rand, type HasRng } from "./arena";
import {
  BLADES,
  BOSS_PATTERNS,
  ENEMIES,
  QUILLS,
  SPELLS,
  bossOf,
  bulletScale,
  derive,
  enemyScale,
  paceScale,
  isBossRoom,
  type BossId,
  type Build,
  type EnemyKind,
  type Pattern,
  type Stats,
  type StatusId,
} from "./content";

export type Src = "blade" | "quill" | "spell" | "proc";
const MAX_DEPTH = 3;
const DASH_TIME = 0.16;
const DASH_SPEED = 620;
const STATUS_TIME: Record<StatusId, number> = { burn: 3, chill: 3, shock: 4 };

export type Enemy = {
  id: number;
  kind: EnemyKind;
  boss: BossId | null;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  /** Seconds until it has finished appearing; harmless and untouchable until then. */
  spawn: number;
  /** Timer and state of its behaviour; `n` counts within a boss pattern. */
  t: number;
  state: number;
  n: number;
  step: number;
  pattern: Pattern | null;
  enraged: boolean;
  /** Locked direction of a charge. */
  dx: number;
  dy: number;
  /** Knockback velocity. */
  kx: number;
  ky: number;
  stun: number;
  burn: number;
  burnTick: number;
  chill: number;
  shock: number;
  marks: number;
  markT: number;
  flash: number;
  orbitCd: number;
};

export type Shot = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dmg: number;
  foe: boolean;
  kind: "quill" | "shard" | "ember" | "foe";
  pierce: number;
  bounce: number;
  life: number;
  chill: boolean;
  /** Ids of enemies already hit, so a piercing shot hits each once. */
  hit: number[];
};

export type Zone = { x: number; y: number; r: number; life: number; tick: number };
export type Pickup = { x: number; y: number; n: number };
export type Pillar = { x: number; y: number; r: number };

export type Hero = {
  x: number;
  y: number;
  hp: number;
  mana: number;
  /** Unit vector of the aim. */
  ax: number;
  ay: number;
  bladeCd: number;
  quillCd: number;
  spellCd: number;
  dashCd: number;
  dashT: number;
  dx: number;
  dy: number;
  dashHit: number[];
  /** Seconds of invulnerability left. */
  safe: number;
  swings: number;
  shots: number;
  casts: number;
  bladeKills: number;
  /** Spellblade: what the next swing carries. */
  charged: StatusId | "mark" | null;
  echoT: number;
  echoX: number;
  echoY: number;
};

export type Input = {
  /** Movement, each axis in -1..1. */
  mx: number;
  my: number;
  /** A point to aim at, or null to aim at the nearest enemy. */
  aim: { x: number; y: number } | null;
  blade: boolean;
  quill: boolean;
  spell: boolean;
  dash: boolean;
  /** Swing at what is in reach and shoot the rest, without being asked. */
  auto: boolean;
};
export const idleInput = (): Input => ({ mx: 0, my: 0, aim: null, blade: false, quill: false, spell: false, dash: false, auto: false });

export type Ev =
  | { type: "hit"; x: number; y: number; dmg: number; crit: boolean }
  | { type: "kill"; x: number; y: number; boss: boolean }
  | { type: "hurt"; x: number; y: number; n: number }
  | { type: "blast"; x: number; y: number; r: number; foe: boolean }
  | { type: "bolt"; pts: number[] }
  | { type: "swing"; x: number; y: number; a: number; arc: number; range: number; charged: boolean }
  | { type: "dash"; x: number; y: number }
  | { type: "cast" }
  | { type: "revive" }
  | { type: "enrage" };

export type World = HasRng & {
  seed: number;
  room: number;
  phase: "play" | "cleared" | "dead";
  time: number;
  hero: Hero;
  enemies: Enemy[];
  shots: Shot[];
  zones: Zone[];
  pickups: Pickup[];
  pillars: Pillar[];
  waves: EnemyKind[][];
  wave: number;
  waveT: number;
  /** Ink picked up in this room. */
  ink: number;
  kills: number;
  build: Build;
  stats: Stats;
  revived: boolean;
  orbitA: number;
  nextId: number;
  events: Ev[];
};

// ---- building a room

function planWaves(w: World): EnemyKind[][] {
  const room = w.room;
  const fill = (budget: number): EnemyKind[] => {
    const kinds = (Object.keys(ENEMIES) as EnemyKind[]).filter((k) => ENEMIES[k].from <= room);
    const out: EnemyKind[] = [];
    let left = budget;
    while (left >= 0.5 && out.length < 16) {
      const fits = kinds.filter((k) => ENEMIES[k].cost <= left);
      const kind = pick(w, fits);
      out.push(kind);
      left -= ENEMIES[kind].cost;
    }
    return out;
  };
  if (isBossRoom(room)) return [["boss", ...fill(2 + room * 0.4)]];
  const waves = 2 + (room >= 4 ? 1 : 0) + (room >= 9 ? 1 : 0);
  const budget = 6 + 3 * room;
  return Array.from({ length: waves }, (_, i) => fill((budget / waves) * (0.85 + 0.15 * i)));
}

function planPillars(w: World): Pillar[] {
  const out: Pillar[] = [];
  const pairs = isBossRoom(w.room) ? Math.floor(rand(w) * 2) : Math.floor(rand(w) * 3);
  for (let i = 0; i < pairs; i += 1) {
    const x = 80 + rand(w) * 170;
    const y = 60 + rand(w) * (WORLD_H - 120);
    const r = 16 + rand(w) * 9;
    // Mirrored left and right; the middle stays open for the hero.
    if (out.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + r + 44)) continue;
    out.push({ x, y, r }, { x: WORLD_W - x, y, r });
  }
  return out;
}

export function createWorld(seed: number, room: number, build: Build, carry: { hp?: number; revived?: boolean } = {}): World {
  const stats = derive(build);
  const w: World = {
    rng: (seed ^ Math.imul(room, 0x9e3779b1)) >>> 0,
    seed,
    room,
    phase: "play",
    time: 0,
    hero: {
      x: WORLD_W / 2,
      y: WORLD_H / 2 + (isBossRoom(room) ? 90 : 0),
      hp: clamp(carry.hp ?? stats.maxHp, 1, stats.maxHp),
      mana: stats.maxMana,
      ax: 0,
      ay: -1,
      bladeCd: 0,
      quillCd: 0,
      spellCd: 0,
      dashCd: 0,
      dashT: 0,
      dx: 0,
      dy: 0,
      dashHit: [],
      safe: 0,
      swings: 0,
      shots: 0,
      casts: 0,
      bladeKills: 0,
      charged: null,
      echoT: 0,
      echoX: 0,
      echoY: 0,
    },
    enemies: [],
    shots: [],
    zones: [],
    pickups: [],
    pillars: [],
    waves: [],
    wave: 0,
    waveT: 0,
    ink: 0,
    kills: 0,
    build,
    stats,
    revived: carry.revived === true,
    orbitA: 0,
    nextId: 1,
    events: [],
  };
  w.pillars = planPillars(w);
  w.waves = planWaves(w);
  return w;
}

export function addEnemy(w: World, kind: EnemyKind, x: number, y: number, spawn = 0): Enemy {
  const def = ENEMIES[kind];
  const hp = Math.round(def.hp * enemyScale(w.room));
  const e: Enemy = {
    id: w.nextId++,
    kind,
    boss: kind === "boss" ? bossOf(Math.max(5, w.room - (w.room % 5))) : null,
    x,
    y,
    r: def.r,
    hp,
    maxHp: hp,
    spawn,
    t: 0.8 + rand(w) * 1.2,
    state: 0,
    n: 0,
    step: 0,
    pattern: null,
    enraged: false,
    dx: 0,
    dy: 0,
    kx: 0,
    ky: 0,
    stun: 0,
    burn: 0,
    burnTick: 0,
    chill: 0,
    shock: 0,
    marks: 0,
    markT: 0,
    flash: 0,
    orbitCd: 0,
  };
  w.enemies.push(e);
  return e;
}

const inPillar = (w: World, x: number, y: number, pad: number): boolean => w.pillars.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + pad);

/** A free spot away from the hero. */
function freeSpot(w: World, away: number): { x: number; y: number } {
  let x = WORLD_W / 2;
  let y = 60;
  for (let i = 0; i < 24; i += 1) {
    x = 30 + rand(w) * (WORLD_W - 60);
    y = 30 + rand(w) * (WORLD_H - 60);
    if (Math.hypot(x - w.hero.x, y - w.hero.y) >= away && !inPillar(w, x, y, 16)) break;
  }
  return { x, y };
}

function spawnWave(w: World): void {
  for (const kind of w.waves[w.wave] ?? []) {
    if (kind === "boss") addEnemy(w, kind, WORLD_W / 2, 80, 1.2);
    else {
      const at = freeSpot(w, 150);
      addEnemy(w, kind, at.x, at.y, 0.8 + rand(w) * 0.4);
    }
  }
  w.wave += 1;
  w.waveT = 0;
}

// ---- damage, statuses, chains

const live = (e: Enemy): boolean => e.hp > 0 && e.spawn <= 0;

/** The closest live enemy to a point, optionally within a distance and not in `skip`. */
export function nearest(w: World, x: number, y: number, within = Infinity, skip: readonly number[] = []): Enemy | null {
  let best: Enemy | null = null;
  let bestD = within;
  for (const e of w.enemies) {
    if (!live(e) || skip.includes(e.id)) continue;
    const d = Math.hypot(e.x - x, e.y - y) - e.r;
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

export function addMark(w: World, e: Enemy, n = 1): void {
  if (e.hp <= 0) return;
  e.marks = Math.min(w.stats.markCap, e.marks + n);
  e.markT = 6;
}

export function applyStatus(w: World, e: Enemy, status: StatusId, depth = 0): void {
  if (e.hp <= 0) return;
  e[status] = STATUS_TIME[status] * (e.kind === "boss" && status === "chill" ? 0.5 : 1);
  const rank = w.build.ranks.overload;
  const count = (e.burn > 0 ? 1 : 0) + (e.chill > 0 ? 1 : 0) + (e.shock > 0 ? 1 : 0);
  if (rank > 0 && count >= 2 && depth < MAX_DEPTH) {
    // Overload: the statuses are spent in an explosion.
    e.burn = e.chill = e.shock = 0;
    blast(w, e.x, e.y, 64, 14 * rank * w.stats.spellMult, "proc", { depth: depth + 1 });
  }
}

/** A spell touching an enemy: its own status, plus shock with Stormcall. */
function spellTouch(w: World, e: Enemy, status: StatusId | "mark", depth: number): void {
  if (status === "mark") addMark(w, e);
  else applyStatus(w, e, status, depth);
  if ((w.build.boons.stormcall ?? 0) > 0 && status !== "shock") applyStatus(w, e, "shock", depth);
}

export function hurt(w: World, e: Enemy, base: number, src: Src, o: { crit?: boolean; depth?: number } = {}): void {
  if (!live(e)) return;
  let dmg = base;
  const crit = o.crit === true || (src !== "proc" && rand(w) < w.stats.crit);
  if (crit) dmg *= 2;
  if (e.shock > 0) dmg *= 1.25;
  dmg *= 1 + w.stats.markAmp * e.marks;
  dmg = Math.max(1, Math.round(dmg));
  e.hp -= dmg;
  e.flash = 0.12;
  w.events.push({ type: "hit", x: e.x, y: e.y - e.r, dmg, crit });
  if (e.hp <= 0) kill(w, e, src, o.depth ?? 0);
}

function kill(w: World, e: Enemy, src: Src, depth: number): void {
  const ranks = w.build.ranks;
  const hero = w.hero;
  w.kills += 1;
  w.events.push({ type: "kill", x: e.x, y: e.y, boss: e.kind === "boss" });
  const ink = Math.max(1, Math.round(ENEMIES[e.kind].ink * w.stats.inkMult));
  const drops = e.kind === "boss" ? 6 : 1;
  for (let i = 0; i < drops; i += 1) {
    w.pickups.push({ x: e.x + (drops > 1 ? (rand(w) - 0.5) * 50 : 0), y: e.y + (drops > 1 ? (rand(w) - 0.5) * 50 : 0), n: Math.ceil(ink / drops) });
  }
  if (e.burn > 0 && ranks.wildfire > 0 && depth < MAX_DEPTH) {
    blast(w, e.x, e.y, 54, 6 * ranks.wildfire * w.stats.spellMult, "proc", { status: "burn", depth: depth + 1 });
  }
  if (src === "blade") {
    hero.bladeKills += 1;
    if (ranks.siphon > 0) {
      hero.mana = Math.min(w.stats.maxMana, hero.mana + 8 * ranks.siphon);
      if (hero.bladeKills % (10 - 2 * ranks.siphon) === 0) hero.hp = Math.min(w.stats.maxHp, hero.hp + 1);
    }
  }
  if (e.kind === "boss") {
    // The boss takes its bullets and its helpers with it.
    w.shots = w.shots.filter((s) => !s.foe);
    for (const o of w.enemies) if (o !== e && o.hp > 0) o.hp = 0;
  }
}

/** Damage everything in a circle, optionally leaving a status. */
export function blast(
  w: World,
  x: number,
  y: number,
  r: number,
  dmg: number,
  src: Src,
  o: { status?: StatusId | "mark"; depth?: number; skip?: Enemy } = {},
): void {
  const depth = o.depth ?? 0;
  w.events.push({ type: "blast", x, y, r, foe: false });
  for (const e of w.enemies) {
    if (!live(e) || e === o.skip || Math.hypot(e.x - x, e.y - y) > r + e.r) continue;
    if (o.status) {
      if (src === "spell") spellTouch(w, e, o.status, depth);
      else if (o.status === "mark") addMark(w, e);
      else applyStatus(w, e, o.status, depth);
    }
    hurt(w, e, dmg, src, { depth });
  }
}

export function hurtHero(w: World, n: number): void {
  const hero = w.hero;
  if (w.phase !== "play" || hero.safe > 0 || hero.dashT > 0) return;
  hero.hp -= n;
  hero.safe = 0.9;
  w.events.push({ type: "hurt", x: hero.x, y: hero.y, n });
  const thorns = w.build.boons.thorns ?? 0;
  if (thorns > 0) blast(w, hero.x, hero.y, 95, 15 * thorns, "proc");
  if (hero.hp > 0) return;
  if (w.build.ranks.secondwind > 0 && !w.revived) {
    w.revived = true;
    hero.hp = Math.ceil(w.stats.maxHp / 2);
    hero.safe = 2;
    w.shots = w.shots.filter((s) => !s.foe);
    w.events.push({ type: "revive" });
    return;
  }
  hero.hp = 0;
  w.phase = "dead";
}

// ---- the hero's attacks

function bladeHit(w: World, e: Enemy, mult: number, charged: StatusId | "mark" | null): void {
  const s = w.stats;
  const ranks = w.build.ranks;
  const def = BLADES[w.build.loadout.blade];
  const marks = e.marks;
  let dmg = s.bladeDmg * mult;
  if (marks > 0) {
    dmg *= 1 + 0.5 * marks;
    e.marks = 0;
  }
  const shatter = e.chill > 0 && ranks.shatter > 0;
  if (shatter) e.chill = 0;
  if (e.kind !== "boss") {
    const d = Math.hypot(e.x - w.hero.x, e.y - w.hero.y) || 1;
    e.kx += ((e.x - w.hero.x) / d) * def.push;
    e.ky += ((e.y - w.hero.y) / d) * def.push;
    e.stun = Math.max(e.stun, def.stun);
  }
  if ((w.build.boons.burnblade ?? 0) > 0) applyStatus(w, e, "burn");
  if (charged && charged !== "mark") applyStatus(w, e, charged);
  hurt(w, e, dmg, "blade", { crit: shatter });
  if (charged === "mark") addMark(w, e, s.markCap);
  if (marks > 0 && ranks.rupture > 0) {
    blast(w, e.x, e.y, 46 + 8 * marks, s.bladeDmg * 0.5 * marks * ranks.rupture, "proc", { depth: 1, skip: e });
  }
  if (shatter) {
    const n = 4 * ranks.shatter;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 + 0.3;
      w.shots.push({
        x: e.x,
        y: e.y,
        vx: Math.cos(a) * 300,
        vy: Math.sin(a) * 300,
        r: 3,
        dmg: s.bladeDmg * 0.4,
        foe: false,
        kind: "shard",
        pierce: 1,
        bounce: 0,
        life: 0.5,
        chill: false,
        hit: [e.id],
      });
    }
  }
}

function swing(w: World): void {
  const hero = w.hero;
  const s = w.stats;
  hero.swings += 1;
  hero.bladeCd = s.bladeCd;
  const whirl = w.build.ranks.whirl > 0 && hero.swings % 4 === 0;
  const arc = whirl ? Math.PI * 2 : s.bladeArc;
  const charged = hero.charged;
  hero.charged = null;
  const mult = (whirl ? 2 : 1) * (charged ? 2 : 1);
  const a = Math.atan2(hero.ay, hero.ax);
  const inArc = (x: number, y: number, r: number): boolean => {
    const d = Math.hypot(x - hero.x, y - hero.y);
    if (d - r > s.bladeRange) return false;
    return d < HERO_R + r || arc >= Math.PI * 2 - 0.01 || Math.abs(angleDiff(Math.atan2(y - hero.y, x - hero.x), a)) <= arc / 2;
  };
  w.events.push({ type: "swing", x: hero.x, y: hero.y, a, arc, range: s.bladeRange, charged: charged != null || whirl });
  for (const e of w.enemies) if (live(e) && inArc(e.x, e.y, e.r)) bladeHit(w, e, mult, charged);
  // A swing cuts enemy bullets out of the air.
  w.shots = w.shots.filter((b) => !b.foe || !inArc(b.x, b.y, b.r));
}

function quillShot(w: World, a: number, chill: boolean): void {
  const hero = w.hero;
  const def = QUILLS[w.build.loadout.quill];
  w.shots.push({
    x: hero.x + Math.cos(a) * HERO_R,
    y: hero.y + Math.sin(a) * HERO_R,
    vx: Math.cos(a) * def.speed,
    vy: Math.sin(a) * def.speed,
    r: 3,
    dmg: w.stats.quillDmg,
    foe: false,
    kind: "quill",
    pierce: w.stats.quillPierce,
    bounce: def.bounce,
    life: 1.6,
    chill,
    hit: [],
  });
}

function fire(w: World): void {
  const hero = w.hero;
  const s = w.stats;
  hero.shots += 1;
  hero.quillCd = s.quillCd;
  const chill = (w.build.boons.frostquill ?? 0) > 0 && hero.shots % 3 === 0;
  const a = Math.atan2(hero.ay, hero.ax);
  const spread = QUILLS[w.build.loadout.quill].spread || 0.12;
  for (let i = 0; i < s.quillCount; i += 1) quillShot(w, a + (i - (s.quillCount - 1) / 2) * spread, chill);
}

function quillHit(w: World, e: Enemy, shot: Shot): void {
  const shocked = e.shock > 0;
  hurt(w, e, shot.dmg, "quill");
  addMark(w, e);
  if (shot.chill) applyStatus(w, e, "chill");
  const arcs = w.build.ranks.conductor;
  if (!shocked || arcs <= 0) return;
  // Conductor: lightning jumps from a shocked enemy to its neighbours.
  const seen = [e.id];
  for (let i = 0; i < arcs; i += 1) {
    const o = nearest(w, e.x, e.y, 150, seen);
    if (!o) break;
    seen.push(o.id);
    w.events.push({ type: "bolt", pts: [e.x, e.y, o.x, o.y] });
    hurt(w, o, shot.dmg * 0.6, "proc", { depth: 1 });
  }
}

function castEffect(w: World, tx: number, ty: number): void {
  const hero = w.hero;
  const id = w.build.loadout.spell;
  const dmg = SPELLS[id].dmg * w.stats.spellMult;
  if (id === "ember") {
    const d = Math.hypot(tx - hero.x, ty - hero.y) || 1;
    w.shots.push({
      x: hero.x,
      y: hero.y,
      vx: ((tx - hero.x) / d) * 300,
      vy: ((ty - hero.y) / d) * 300,
      r: 6,
      dmg,
      foe: false,
      kind: "ember",
      pierce: 0,
      bounce: 0,
      life: clamp(d / 300, 0.15, 1.2),
      chill: false,
      hit: [],
    });
  } else if (id === "frost") {
    w.shots = w.shots.filter((b) => !b.foe || Math.hypot(b.x - hero.x, b.y - hero.y) > 115);
    blast(w, hero.x, hero.y, 115, dmg, "spell", { status: "chill" });
  } else if (id === "spark") {
    const pts = [hero.x, hero.y];
    const seen: number[] = [];
    let from = { x: tx, y: ty };
    for (let i = 0; i < 5; i += 1) {
      const e = nearest(w, from.x, from.y, i === 0 ? Infinity : 130, seen);
      if (!e) break;
      seen.push(e.id);
      pts.push(e.x, e.y);
      from = { x: e.x, y: e.y };
      spellTouch(w, e, "shock", 0);
      hurt(w, e, dmg, "spell");
    }
    if (pts.length > 2) w.events.push({ type: "bolt", pts });
  } else {
    // Rift: a well no further than a short throw away.
    const d = Math.hypot(tx - hero.x, ty - hero.y) || 1;
    const reach = Math.min(d, 220);
    w.zones.push({
      x: clamp(hero.x + ((tx - hero.x) / d) * reach, 20, WORLD_W - 20),
      y: clamp(hero.y + ((ty - hero.y) / d) * reach, 20, WORLD_H - 20),
      r: 85,
      life: 2.5,
      tick: 0,
    });
  }
}

function cast(w: World, input: Input): void {
  const hero = w.hero;
  const def = SPELLS[w.build.loadout.spell];
  hero.mana -= def.cost;
  hero.spellCd = w.stats.spellCd;
  hero.casts += 1;
  const target = input.aim ?? nearest(w, hero.x, hero.y) ?? { x: hero.x + hero.ax * 120, y: hero.y + hero.ay * 120 };
  if (w.build.ranks.spellblade > 0) hero.charged = def.status;
  w.events.push({ type: "cast" });
  castEffect(w, target.x, target.y);
  if (w.build.ranks.echo > 0 && hero.casts % 3 === 0) {
    hero.echoT = 0.4;
    hero.echoX = target.x;
    hero.echoY = target.y;
  }
}

// ---- stepping

function pushOut(w: World, o: { x: number; y: number }, r: number): void {
  o.x = clamp(o.x, WALL + r, WORLD_W - WALL - r);
  o.y = clamp(o.y, WALL + r, WORLD_H - WALL - r);
  for (const p of w.pillars) {
    const d = Math.hypot(o.x - p.x, o.y - p.y);
    const min = p.r + r;
    if (d >= min) continue;
    const ux = d > 0.001 ? (o.x - p.x) / d : 1;
    const uy = d > 0.001 ? (o.y - p.y) / d : 0;
    o.x = p.x + ux * min;
    o.y = p.y + uy * min;
  }
}

function stepHero(w: World, input: Input): void {
  const hero = w.hero;
  const s = w.stats;
  hero.bladeCd -= DT;
  hero.quillCd -= DT;
  hero.spellCd -= DT;
  hero.dashCd -= DT;
  hero.safe -= DT;
  hero.mana = Math.min(s.maxMana, hero.mana + s.manaRegen * DT);

  const foe = nearest(w, hero.x, hero.y);
  const target = input.aim ?? foe;
  if (target) {
    const d = Math.hypot(target.x - hero.x, target.y - hero.y);
    if (d > 0.5) {
      hero.ax = (target.x - hero.x) / d;
      hero.ay = (target.y - hero.y) / d;
    }
  }

  let mx = clamp(input.mx, -1, 1);
  let my = clamp(input.my, -1, 1);
  const m = Math.hypot(mx, my);
  if (m > 1) {
    mx /= m;
    my /= m;
  }

  if (input.dash && hero.dashCd <= 0 && hero.dashT <= 0) {
    hero.dashT = DASH_TIME;
    hero.dashCd = s.dashCd;
    hero.safe = Math.max(hero.safe, DASH_TIME + 0.1);
    hero.dx = m > 0.1 ? mx / m : hero.ax;
    hero.dy = m > 0.1 ? my / m : hero.ay;
    hero.dashHit = [];
    w.events.push({ type: "dash", x: hero.x, y: hero.y });
    if (w.build.ranks.volley > 0) for (let i = 0; i < 8; i += 1) quillShot(w, (i / 8) * Math.PI * 2, false);
  }
  if (hero.dashT > 0) {
    hero.dashT -= DT;
    hero.x += hero.dx * DASH_SPEED * DT;
    hero.y += hero.dy * DASH_SPEED * DT;
    if (w.build.ranks.afterimage > 0) {
      for (const e of w.enemies) {
        if (!live(e) || hero.dashHit.includes(e.id) || Math.hypot(e.x - hero.x, e.y - hero.y) > e.r + HERO_R + 8) continue;
        hero.dashHit.push(e.id);
        hurt(w, e, s.bladeDmg * 0.6, "proc");
        addMark(w, e);
      }
    }
  } else {
    hero.x += mx * s.speed * DT;
    hero.y += my * s.speed * DT;
  }
  pushOut(w, hero, HERO_R);

  const inReach = foe != null && Math.hypot(foe.x - hero.x, foe.y - hero.y) - foe.r <= s.bladeRange * 0.9;
  if ((input.blade || (input.auto && inReach)) && hero.bladeCd <= 0) swing(w);
  if ((input.quill || (input.auto && foe != null)) && hero.quillCd <= 0) fire(w);
  if (input.spell && hero.spellCd <= 0 && hero.mana >= SPELLS[w.build.loadout.spell].cost) cast(w, input);
  if (hero.echoT > 0) {
    hero.echoT -= DT;
    if (hero.echoT <= 0) castEffect(w, hero.echoX, hero.echoY);
  }

  // Orbiting blades count as blade hits, so they cash in marks.
  const orbit = w.build.boons.orbit ?? 0;
  if (orbit > 0) {
    w.orbitA += DT * 3.2;
    for (let k = 0; k < orbit; k += 1) {
      const a = w.orbitA + (k / orbit) * Math.PI * 2;
      const ox = hero.x + Math.cos(a) * 44;
      const oy = hero.y + Math.sin(a) * 44;
      for (const e of w.enemies) {
        if (!live(e) || e.orbitCd > 0 || Math.hypot(e.x - ox, e.y - oy) > e.r + 7) continue;
        e.orbitCd = 0.5;
        bladeHit(w, e, 0.5, null);
      }
    }
  }
}

function foeShot(w: World, x: number, y: number, a: number, speed: number): void {
  if (w.shots.length > 500) return;
  const v = speed * bulletScale(w.room);
  w.shots.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 4, dmg: 1, foe: true, kind: "foe", pierce: 0, bounce: 0, life: 7, chill: false, hit: [] });
}

function ring(w: World, e: Enemy, n: number, speed: number, offset: number): void {
  for (let i = 0; i < n; i += 1) foeShot(w, e.x, e.y, offset + (i / n) * Math.PI * 2, speed);
}

function fan(w: World, e: Enemy, n: number, spread: number, speed: number): void {
  const a = Math.atan2(w.hero.y - e.y, w.hero.x - e.x);
  for (let i = 0; i < n; i += 1) foeShot(w, e.x, e.y, a + (i - (n - 1) / 2) * spread, speed);
}

function stepBoss(w: World, e: Enemy, ux: number, uy: number, d: number, slow: number): void {
  if (!e.enraged && e.hp <= e.maxHp / 2) {
    e.enraged = true;
    w.events.push({ type: "enrage" });
  }
  const rest = e.enraged ? 0.7 : 1.1;
  const idle = (): void => {
    e.state = 0;
    e.pattern = null;
    e.t = rest;
  };
  e.t -= DT * slow;
  if (e.state === 0) {
    if (d > 130) {
      e.x += ux * ENEMIES.boss.speed * slow * DT;
      e.y += uy * ENEMIES.boss.speed * slow * DT;
    }
    if (e.t > 0) return;
    const patterns = BOSS_PATTERNS[e.boss ?? "scribe"];
    e.pattern = patterns[e.step % patterns.length]!;
    e.step += 1;
    e.state = 1;
    e.n = 0;
    e.t = 0;
    if (e.pattern === "charge") {
      e.state = 2;
      e.t = 0.7;
      e.dx = ux;
      e.dy = uy;
    }
    return;
  }
  if (e.state === 2) {
    // Winding up: the direction is locked and shown.
    if (e.t <= 0) {
      e.state = 3;
      e.t = 0.5;
    }
    return;
  }
  if (e.state === 3) {
    e.x += e.dx * 420 * slow * DT;
    e.y += e.dy * 420 * slow * DT;
    if (e.t <= 0) {
      if (e.enraged) ring(w, e, 10, 120, 0);
      idle();
    }
    return;
  }
  if (e.t > 0) return;
  switch (e.pattern) {
    case "ring":
      ring(w, e, e.enraged ? 22 : 16, 135, e.step * 0.37);
      idle();
      break;
    case "fan":
      fan(w, e, e.enraged ? 7 : 5, 0.2, 200);
      e.n += 1;
      if (e.n >= 2) idle();
      else e.t = 0.35;
      break;
    case "spiral":
      foeShot(w, e.x, e.y, e.n * 0.42, 145);
      if (e.enraged) foeShot(w, e.x, e.y, e.n * 0.42 + Math.PI, 145);
      e.n += 1;
      if (e.n >= 32) idle();
      else e.t = 0.07;
      break;
    case "summon":
      for (let i = 0; i < (e.enraged ? 4 : 3); i += 1) {
        const a = rand(w) * Math.PI * 2;
        addEnemy(w, "mite", clamp(e.x + Math.cos(a) * 50, 20, WORLD_W - 20), clamp(e.y + Math.sin(a) * 50, 20, WORLD_H - 20), 0.6);
      }
      idle();
      break;
    case "blink": {
      const at = freeSpot(w, 130);
      w.events.push({ type: "blast", x: e.x, y: e.y, r: e.r, foe: true });
      e.x = at.x;
      e.y = at.y;
      ring(w, e, 10, 110, rand(w) * 6);
      idle();
      e.t = 0.6;
      break;
    }
    default:
      idle();
  }
}

function stepEnemy(w: World, e: Enemy): void {
  const hero = w.hero;
  const def = ENEMIES[e.kind];
  e.flash -= DT;
  e.orbitCd -= DT;
  if (e.burn > 0) {
    e.burn -= DT;
    e.burnTick += DT;
    if (e.burnTick >= 0.5) {
      e.burnTick = 0;
      hurt(w, e, 2.5 * w.stats.spellMult, "proc");
      if (e.hp <= 0) return;
    }
  }
  e.chill -= DT;
  e.shock -= DT;
  if (e.marks > 0) {
    e.markT -= DT;
    if (e.markT <= 0) e.marks = 0;
  }
  e.x += e.kx * DT;
  e.y += e.ky * DT;
  e.kx *= 0.86;
  e.ky *= 0.86;
  if (e.stun > 0) {
    e.stun -= DT;
    return;
  }
  const slow = (e.chill > 0 ? 0.55 : 1) * paceScale(w.room);
  const d = Math.hypot(hero.x - e.x, hero.y - e.y) || 1;
  const ux = (hero.x - e.x) / d;
  const uy = (hero.y - e.y) / d;
  const go = (vx: number, vy: number, speed: number): void => {
    e.x += vx * speed * slow * DT;
    e.y += vy * speed * slow * DT;
  };
  switch (e.kind) {
    case "blot":
      go(ux, uy, def.speed);
      break;
    case "mite": {
      const sway = Math.sin(w.time * 6 + e.id) * 0.6;
      go(ux - uy * sway, uy + ux * sway, def.speed);
      break;
    }
    case "spitter": {
      const side = e.id % 2 === 0 ? 1 : -1;
      if (d < 120) go(-ux, -uy, def.speed);
      else if (d > 200) go(ux, uy, def.speed);
      else go(-uy * side, ux * side, def.speed * 0.7);
      e.t -= DT * slow;
      if (e.t <= 0 && d < 340) {
        foeShot(w, e.x, e.y, Math.atan2(uy, ux), 185);
        e.t = 1.3;
      }
      break;
    }
    case "charger":
      e.t -= DT * slow;
      if (e.state === 0) {
        go(ux, uy, def.speed);
        if (e.t <= 0 && d < 240) {
          e.state = 1;
          e.t = 0.6;
          e.dx = ux;
          e.dy = uy;
        }
      } else if (e.state === 1) {
        if (e.t <= 0) {
          e.state = 2;
          e.t = 0.42;
        }
      } else {
        go(e.dx, e.dy, 390);
        if (e.t <= 0) {
          e.state = 0;
          e.t = 1.5;
        }
      }
      break;
    case "bomber":
      if (e.state === 0) {
        go(ux, uy, def.speed);
        if (d < 46) {
          e.state = 1;
          e.t = 0.55;
        }
      } else {
        e.t -= DT;
        if (e.t <= 0) {
          // It goes off: bad for the hero, and for its friends.
          w.events.push({ type: "blast", x: e.x, y: e.y, r: 68, foe: true });
          e.hp = 0;
          w.events.push({ type: "kill", x: e.x, y: e.y, boss: false });
          if (d < 68 + HERO_R) hurtHero(w, 2);
          for (const o of w.enemies) if (o !== e && live(o) && Math.hypot(o.x - e.x, o.y - e.y) < 68 + o.r) hurt(w, o, 20, "proc");
        }
      }
      break;
    case "bloom":
      go(ux, uy, def.speed);
      e.t -= DT * slow;
      if (e.t <= 0) {
        ring(w, e, 12, 125, e.n * 0.3);
        e.n += 1;
        e.t = 2;
      }
      break;
    case "bulwark":
      go(ux, uy, def.speed);
      e.t -= DT * slow;
      if (e.t <= 0 && d < 360) {
        fan(w, e, 3, 0.26, 170);
        e.t = 1.8;
      }
      break;
    case "boss":
      stepBoss(w, e, ux, uy, d, slow);
      break;
  }
  if (e.hp > 0 && Math.hypot(hero.x - e.x, hero.y - e.y) < e.r + HERO_R - 2) hurtHero(w, 1);
}

function emberBurst(w: World, s: Shot): void {
  blast(w, s.x, s.y, 58, s.dmg, "spell", { status: "burn" });
}

function stepShots(w: World): void {
  const hero = w.hero;
  const shots = w.shots;
  // Effects below may add shots (shards) or replace the list (a dying boss).
  for (let i = 0; i < shots.length; i += 1) {
    const s = shots[i]!;
    if (s.life <= 0) continue;
    s.x += s.vx * DT;
    s.y += s.vy * DT;
    s.life -= DT;
    let dead = s.life <= 0;
    const outX = s.x < WALL || s.x > WORLD_W - WALL;
    const outY = s.y < WALL || s.y > WORLD_H - WALL;
    if (outX || outY) {
      if (s.bounce > 0) {
        s.bounce -= 1;
        if (outX) s.vx = -s.vx;
        if (outY) s.vy = -s.vy;
        s.x = clamp(s.x, WALL, WORLD_W - WALL);
        s.y = clamp(s.y, WALL, WORLD_H - WALL);
      } else dead = true;
    }
    if (!dead && inPillar(w, s.x, s.y, s.r * 0.5)) dead = true;
    if (!dead && s.foe) {
      if (hero.safe <= 0 && hero.dashT <= 0 && Math.hypot(s.x - hero.x, s.y - hero.y) < s.r + HERO_R - 2) {
        hurtHero(w, s.dmg);
        s.life = 0;
        continue;
      }
    } else if (!dead) {
      for (const e of w.enemies) {
        if (!live(e) || s.hit.includes(e.id) || Math.hypot(e.x - s.x, e.y - s.y) > e.r + s.r) continue;
        if (s.kind === "ember") {
          dead = true;
          break;
        }
        s.hit.push(e.id);
        if (s.kind === "quill") quillHit(w, e, s);
        else hurt(w, e, s.dmg, "proc", { depth: 1 });
        if (s.pierce > 0) s.pierce -= 1;
        else dead = true;
        break;
      }
    }
    if (dead) {
      s.life = 0;
      if (s.kind === "ember") emberBurst(w, s);
    }
  }
  w.shots = w.shots.filter((s) => s.life > 0);
}

function stepZones(w: World): void {
  for (const z of w.zones) {
    z.life -= DT;
    z.tick -= DT;
    const hit = z.tick <= 0;
    if (hit) z.tick = 0.25;
    for (const e of w.enemies) {
      if (!live(e)) continue;
      const d = Math.hypot(e.x - z.x, e.y - z.y);
      if (d > z.r + e.r) continue;
      if (e.kind !== "boss" && d > 6) {
        e.x += ((z.x - e.x) / d) * 95 * DT;
        e.y += ((z.y - e.y) / d) * 95 * DT;
      }
      if (hit) {
        spellTouch(w, e, "mark", 0);
        hurt(w, e, SPELLS.rift.dmg * w.stats.spellMult, "proc");
      }
    }
  }
  w.zones = w.zones.filter((z) => z.life > 0);
}

function stepPickups(w: World): void {
  const hero = w.hero;
  w.pickups = w.pickups.filter((p) => {
    const d = Math.hypot(hero.x - p.x, hero.y - p.y);
    if (d < HERO_R + 8) {
      w.ink += p.n;
      return false;
    }
    if (d < 80) {
      p.x += ((hero.x - p.x) / d) * 260 * DT;
      p.y += ((hero.y - p.y) / d) * 260 * DT;
    }
    return true;
  });
}

export function step(w: World, input: Input): void {
  if (w.phase !== "play") return;
  w.time += DT;
  if (w.wave === 0) spawnWave(w);
  stepHero(w, input);
  // A boss's summons join the list while it is being walked.
  for (let i = 0; i < w.enemies.length; i += 1) {
    const e = w.enemies[i]!;
    if (e.hp <= 0) continue;
    if (e.spawn > 0) {
      e.spawn -= DT;
      continue;
    }
    stepEnemy(w, e);
    if (w.phase !== "play") return;
  }
  // Enemies do not stack on each other.
  for (let i = 0; i < w.enemies.length; i += 1) {
    const a = w.enemies[i]!;
    if (!live(a)) continue;
    for (let j = i + 1; j < w.enemies.length; j += 1) {
      const b = w.enemies[j]!;
      if (!live(b)) continue;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const min = a.r + b.r;
      if (d >= min || d < 0.001) continue;
      const push = (min - d) / 2;
      const ux = (b.x - a.x) / d;
      const uy = (b.y - a.y) / d;
      if (a.kind !== "boss") {
        a.x -= ux * push;
        a.y -= uy * push;
      }
      if (b.kind !== "boss") {
        b.x += ux * push;
        b.y += uy * push;
      }
    }
    pushOut(w, a, a.r);
  }
  stepShots(w);
  if (w.phase !== "play") return;
  stepZones(w);
  stepPickups(w);
  w.enemies = w.enemies.filter((e) => e.hp > 0);
  w.waveT += DT;
  // The next wave does not wait for the last straggler.
  if (w.enemies.length === 0 || (w.wave < w.waves.length && (w.enemies.length <= 2 || w.waveT > 10))) {
    if (w.wave < w.waves.length) spawnWave(w);
    else {
      // Cleared: whatever ink is still on the floor comes along.
      for (const p of w.pickups) w.ink += p.n;
      w.pickups = [];
      w.shots = [];
      w.phase = "cleared";
    }
  }
  if (w.events.length > 600) w.events.splice(0, w.events.length - 600);
}

export function drainEvents(w: World): Ev[] {
  const out = w.events;
  w.events = [];
  return out;
}

/** Turns real elapsed time into whole fixed steps. */
export function createStepper(): (w: World, input: Input, elapsedSeconds: number) => number {
  let acc = 0;
  return (w, input, elapsedSeconds) => {
    acc += Math.min(0.1, Math.max(0, elapsedSeconds));
    let steps = 0;
    while (acc >= DT - 1e-9) {
      step(w, input);
      acc -= DT;
      steps += 1;
    }
    return steps;
  };
}
