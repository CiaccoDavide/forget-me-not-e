/**
 * Inkstrike (#180): the rules of one room. The ball is the hero, bricks are
 * the enemies. Pure and deterministic: a fixed timestep and the world's own
 * seeded generator, so the same seed and the same inputs give the same
 * fight. Skills fire on triggers and produce effects (bullets, explosions,
 * lightning, auras, maluses); items and relics hook into the effect types,
 * which is what lets builds chain. Chains are depth-limited so they end.
 */
import {
  BRICKS,
  SKILLS,
  abyssDamage,
  derive,
  hpScale,
  shotDamage,
  type BossKind,
  type BrickKind,
  type Derived,
  type ItemId,
  type Loadout,
  type RelicId,
  type SkillId,
  type Trigger,
} from "./content";
import {
  BALL_R,
  BRICK_H,
  BRICK_W,
  COLS,
  DT,
  GAP,
  LEFT,
  MAX_ROWS,
  START_X,
  START_Y,
  WORLD_H,
  WORLD_W,
  cellX,
  cellY,
  rand,
  randInt,
} from "./field";
import { generateRoom } from "./generate";

export type Brick = {
  id: number;
  kind: BrickKind;
  boss: BossKind | null;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  /** Behaviour timer (shots, healing, spawning, boss attacks). */
  t: number;
  /** Second timer for bosses (minions). */
  t2: number;
  vx: number;
  /** Seconds left of each malus. */
  burn: number;
  burnTick: number;
  brittle: number;
  shock: number;
  /** Boss phase (1 or 2). */
  phase: number;
  /** Time of the last overload explosion on this brick. */
  overloadAt: number;
  /** Time the dashing ball last passed through this brick. */
  piercedAt: number;
};

export type Bumper = { x: number; y: number; r: number };

export type Shot = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  enemy: boolean;
  /** Homing spark (swarm). */
  homing: boolean;
  life: number;
  /** Effect depth this shot was created at. */
  depth: number;
};

/** A telegraphed lightning strike on a column (storm core). */
export type Strike = { x: number; w: number; in: number; dmg: number };

export type Ball = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  /** Deflect charges (fractional while recharging). */
  focus: number;
  /** Seconds of extra speed left, and how much. */
  boost: number;
  boostMul: number;
  /** Seconds of piercing left (dash). */
  pierce: number;
  shield: boolean;
  /** Seconds during which nothing can hurt the ball. */
  invuln: number;
  /** Brick hits since the last wall (momentum). */
  combo: number;
  /** Wall bounces stored by the static relic. */
  charge: number;
  doubleNext: boolean;
  /** Brick hits so far (burst counts every fifth). */
  hits: number;
};

export type Phase = "play" | "cleared" | "dead";

/** What happened, for the renderer. Never read back by the rules. */
export type Ev =
  | { type: "hit"; x: number; y: number; dmg: number; crit: boolean }
  | { type: "kill"; x: number; y: number; kind: BrickKind }
  | { type: "explosion"; x: number; y: number; r: number }
  | { type: "lightning"; pts: number[] }
  | { type: "hurt"; x: number; y: number; n: number }
  | { type: "block"; x: number; y: number }
  | { type: "deflect"; x: number; y: number }
  | { type: "abyss"; x: number }
  | { type: "wall"; x: number; y: number }
  | { type: "strike"; x: number; w: number }
  | { type: "bossPhase"; boss: BossKind }
  | { type: "skill"; id: SkillId }
  | { type: "cleared" };

export type World = {
  seed: number;
  rng: number;
  room: number;
  loadout: Loadout;
  stats: Derived;
  ball: Ball;
  bricks: Brick[];
  bumpers: Bumper[];
  shots: Shot[];
  strikes: Strike[];
  phase: Phase;
  /** Gold earned in this room (fractions carried in `goldFrac`). */
  gold: number;
  goldFrac: number;
  kills: number;
  time: number;
  /** Seconds since the ball last hit a brick. */
  stall: number;
  /** Seconds until each skill can fire again. */
  cds: Partial<Record<SkillId, number>>;
  /** Skill triggers so far (echo fires every third twice). */
  triggers: number;
  /** Second wind already spent in this run. */
  revived: boolean;
  nextId: number;
  events: Ev[];
};

const MAX_DEPTH = 3;
const MAX_SHOTS = 90;
const MAX_BRICKS = 80;
const MAX_EVENTS = 300;
const STALL_SECONDS = 9;
const MIN_VY = 0.22;
const AURA_R = 58;
const MAGNET_R = 150;
const MAGNET_PULL = 300;

// ---------------------------------------------------------------- helpers

const item = (w: World, id: ItemId): boolean => w.loadout.items.includes(id);
const relic = (w: World, id: RelicId): boolean => w.loadout.relics.includes(id);
const skill = (w: World, id: SkillId): boolean => w.loadout.skills.includes(id);

function emit(w: World, e: Ev): void {
  if (w.events.length >= MAX_EVENTS) w.events.shift();
  w.events.push(e);
}

/** Take the events gathered so far (renderer side). */
export function drainEvents(w: World): Ev[] {
  if (w.events.length === 0) return [];
  const out = w.events;
  w.events = [];
  return out;
}

const cx = (b: Brick): number => b.x + b.w / 2;
const cy = (b: Brick): number => b.y + b.h / 2;
/** Walls are scenery: they neither count as enemies nor take damage. */
export const isEnemy = (b: Brick): boolean => b.kind !== "wall";

/** A phase brick is untouchable half of the time. */
export function phasedOut(w: World, b: Brick): boolean {
  return b.kind === "phase" && Math.floor(w.time / 2 + b.id) % 2 === 1;
}

export function ballSpeed(w: World): number {
  return w.stats.speed * (w.ball.boost > 0 ? w.ball.boostMul : 1);
}

function setHeading(w: World, dx: number, dy: number): void {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return;
  const s = ballSpeed(w);
  w.ball.vx = (dx / len) * s;
  w.ball.vy = (dy / len) * s;
}

function nearestBrick(w: World, x: number, y: number, skip?: ReadonlySet<Brick>, maxDist = Infinity): Brick | null {
  let best: Brick | null = null;
  let bestD = maxDist * maxDist;
  for (const b of w.bricks) {
    if (!isEnemy(b) || b.hp <= 0 || skip?.has(b) || phasedOut(w, b)) continue;
    const d = (cx(b) - x) ** 2 + (cy(b) - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

// ------------------------------------------------------------ world set-up

export function addBrick(
  w: World,
  kind: BrickKind,
  x: number,
  y: number,
  bw = BRICK_W,
  bh = BRICK_H,
  boss: BossKind | null = null,
): Brick {
  const scale = hpScale(w.room);
  const hp = kind === "wall" ? 1 : Math.ceil(BRICKS[kind].hp * scale);
  const b: Brick = {
    id: w.nextId,
    kind,
    boss,
    x,
    y,
    w: bw,
    h: bh,
    hp,
    maxHp: hp,
    // Stagger timers so mirrored bricks do not act in the same instant.
    t: 1.2 + (w.nextId % 5) * 0.35,
    t2: 6,
    vx: kind === "mover" ? (w.nextId % 2 === 0 ? 30 : -30) : boss === "hive" ? 40 : 0,
    burn: 0,
    burnTick: 0,
    brittle: 0,
    shock: 0,
    phase: 1,
    overloadAt: -10,
    piercedAt: -10,
  };
  w.nextId += 1;
  w.bricks.push(b);
  return b;
}

export type RunCarry = { hp?: number; revived?: boolean };

/** Build a room for a ball with this loadout. `carry` keeps health between rooms. */
export function createWorld(seed: number, room: number, loadout: Loadout, carry: RunCarry = {}): World {
  const stats = derive(loadout);
  const w: World = {
    seed: seed >>> 0,
    rng: (seed ^ Math.imul(room, 0x9e3779b1)) >>> 0,
    room,
    loadout,
    stats,
    ball: {
      x: START_X,
      y: START_Y,
      vx: 0,
      vy: -stats.speed,
      hp: Math.min(stats.maxHp, carry.hp ?? stats.maxHp),
      focus: stats.focusMax,
      boost: 0,
      boostMul: 1,
      pierce: 0,
      shield: false,
      invuln: 0,
      combo: 0,
      charge: 0,
      doubleNext: false,
      hits: 0,
    },
    bricks: [],
    bumpers: [],
    shots: [],
    strikes: [],
    phase: "play",
    gold: 0,
    goldFrac: 0,
    kills: 0,
    time: 0,
    stall: 0,
    cds: {},
    triggers: 0,
    revived: carry.revived === true,
    nextId: 1,
    events: [],
  };
  const plan = generateRoom(w, room);
  for (const spec of plan.bricks) {
    const bw = (spec.w ?? 1) * BRICK_W + ((spec.w ?? 1) - 1) * GAP;
    const bh = (spec.h ?? 1) * BRICK_H + ((spec.h ?? 1) - 1) * GAP;
    addBrick(w, spec.kind, cellX(spec.col), cellY(spec.row), bw, bh, spec.boss ?? null);
  }
  w.bumpers = plan.bumpers.map((b) => ({ ...b }));
  // The opening shot leans a little to one side, never straight up a gap.
  const a = (rand(w) - 0.5) * 0.9;
  setHeading(w, Math.sin(a), -Math.cos(a));
  return w;
}

// ------------------------------------------------------------------ effects

function addGold(w: World, amount: number): void {
  w.goldFrac += amount * w.stats.goldMul;
  const whole = Math.floor(w.goldFrac);
  w.gold += whole;
  w.goldFrac -= whole;
}

function hurtBall(w: World, amount: number): void {
  const ball = w.ball;
  if (w.phase !== "play" || ball.invuln > 0 || amount <= 0) return;
  if (ball.shield) {
    ball.shield = false;
    ball.invuln = 0.4;
    emit(w, { type: "block", x: ball.x, y: ball.y });
    return;
  }
  ball.hp -= amount;
  ball.invuln = 0.6;
  emit(w, { type: "hurt", x: ball.x, y: ball.y, n: amount });
  if (ball.hp <= 0) {
    if (relic(w, "secondwind") && !w.revived) {
      w.revived = true;
      ball.hp = Math.min(w.stats.maxHp, 4);
      ball.invuln = 1.5;
    } else {
      ball.hp = 0;
      w.phase = "dead";
      return;
    }
  }
  fire(w, "hurt", null, 0);
}

function killBrick(w: World, b: Brick, source: Source, depth: number): void {
  b.hp = 0;
  w.bricks = w.bricks.filter((x) => x !== b);
  w.kills += 1;
  const x = cx(b);
  const y = cy(b);
  emit(w, { type: "kill", x, y, kind: b.kind });
  addGold(w, BRICKS[b.kind].gold * (b.kind === "boss" && relic(w, "bounty") ? 2 : 1) * (b.kind === "boss" ? 1 + w.room / 10 : 1));
  if (relic(w, "vampire") && w.kills % 8 === 0 && w.ball.hp < w.stats.maxHp) w.ball.hp += 1;
  if (b.kind === "splitter") {
    // Two half-width shards where it stood.
    const half = (b.w - GAP) / 2;
    addBrick(w, "shard", b.x, b.y, half, b.h);
    addBrick(w, "shard", b.x + half + GAP, b.y, half, b.h);
  } else if (b.kind === "bomb") {
    explode(w, x, y, 70, 2, depth + 1, true);
  }
  // Chain reaction: what an explosion kills, explodes.
  if (source === "explosion" && relic(w, "chain") && depth < MAX_DEPTH) explode(w, x, y, 46, 1, depth + 1);
  fire(w, "kill", b, depth);
}

export type Source = "hit" | "bullet" | "explosion" | "lightning" | "burn" | "aura";

/** Damage a brick through armour and maluses; returns what it actually lost. */
export function damageBrick(w: World, b: Brick, amount: number, source: Source, depth = 0): number {
  if (b.hp <= 0 || !isEnemy(b) || phasedOut(w, b)) return 0;
  let n = amount + (b.brittle > 0 ? 1 : 0);
  const armoured = b.kind === "armored";
  if (armoured) n -= 1;
  if (n <= 0) {
    emit(w, { type: "block", x: cx(b), y: cy(b) });
    return 0;
  }
  b.hp -= n;
  if (b.boss && b.phase === 1 && b.hp > 0 && b.hp <= b.maxHp / 2) {
    b.phase = 2;
    b.t = 1;
    if (b.boss === "hive") b.vx = Math.sign(b.vx || 1) * 70;
    emit(w, { type: "bossPhase", boss: b.boss });
  }
  if (b.hp <= 0) killBrick(w, b, source, depth);
  return n;
}

/** Everything in a radius takes damage. `hurtsBall`: enemy bombs reach the ball too. */
export function explode(w: World, x: number, y: number, r: number, dmg: number, depth: number, hurtsBall = false): void {
  if (depth > MAX_DEPTH) return;
  emit(w, { type: "explosion", x, y, r });
  for (const b of [...w.bricks]) {
    if (b.hp <= 0 || !isEnemy(b)) continue;
    const nx = Math.max(b.x, Math.min(x, b.x + b.w));
    const ny = Math.max(b.y, Math.min(y, b.y + b.h));
    if ((nx - x) ** 2 + (ny - y) ** 2 > r * r) continue;
    // Tinderbox: explosions leave fire behind.
    if (item(w, "tinder")) b.burn = Math.max(b.burn, 3);
    damageBrick(w, b, dmg, "explosion", depth);
  }
  if (hurtsBall && Math.hypot(w.ball.x - x, w.ball.y - y) <= r + BALL_R) hurtBall(w, dmg);
}

/** Lightning jumps from brick to brick, shocking each. */
export function lightning(w: World, fromX: number, fromY: number, first: Brick | null, jumps: number, dmg: number, depth: number): void {
  if (depth > MAX_DEPTH) return;
  const reach = 120;
  const total = jumps + (item(w, "prism") ? 2 : 0);
  const done = new Set<Brick>();
  const pts = [fromX, fromY];
  let x = fromX;
  let y = fromY;
  let target = first ?? nearestBrick(w, x, y, done, reach);
  for (let i = 0; i < total && target; i += 1) {
    done.add(target);
    x = cx(target);
    y = cy(target);
    pts.push(x, y);
    target.shock = Math.max(target.shock, 1.5);
    const burning = target.burn > 0;
    const hit = target;
    damageBrick(w, hit, dmg, "lightning", depth);
    // Overload: lightning into a burning brick blows up.
    if (burning && relic(w, "overload") && depth < MAX_DEPTH && w.time - hit.overloadAt > 0.5) {
      hit.overloadAt = w.time;
      explode(w, x, y, 52, Math.max(1, dmg), depth + 1);
    }
    target = nearestBrick(w, x, y, done, reach);
  }
  if (pts.length > 2) emit(w, { type: "lightning", pts });
}

function bullet(w: World, x: number, y: number, dx: number, dy: number, dmg: number, depth: number, homing = false): void {
  if (w.shots.length >= MAX_SHOTS) return;
  const len = Math.hypot(dx, dy) || 1;
  const speed = homing ? 260 : 420;
  w.shots.push({ x, y, vx: (dx / len) * speed, vy: (dy / len) * speed, dmg, enemy: false, homing, life: homing ? 3 : 2.2, depth });
}

function enemyShot(w: World, x: number, y: number, dx: number, dy: number): void {
  if (w.shots.length >= MAX_SHOTS) return;
  const len = Math.hypot(dx, dy) || 1;
  w.shots.push({ x, y, vx: (dx / len) * 170, vy: (dy / len) * 170, dmg: shotDamage(w.room), enemy: true, homing: false, life: 6, depth: 0 });
}

/** One skill does its thing. `target` is the brick involved, if any. */
function cast(w: World, id: SkillId, target: Brick | null, depth: number): void {
  const ball = w.ball;
  const power = w.stats.power;
  switch (id) {
    case "volley": {
      const a = Math.atan2(ball.vy, ball.vx);
      for (const off of [-0.22, 0, 0.22]) bullet(w, ball.x, ball.y, Math.cos(a + off), Math.sin(a + off), power, depth);
      break;
    }
    case "burst":
      explode(w, ball.x, ball.y, 62, power, depth + 1);
      break;
    case "arc":
      lightning(w, ball.x, ball.y, target && target.hp > 0 ? target : null, 2, power, depth + 1);
      break;
    case "aura": {
      const r = AURA_R * (item(w, "lens") ? 1.5 : 1);
      for (const b of [...w.bricks]) {
        if (!isEnemy(b) || b.hp <= 0) continue;
        const nx = Math.max(b.x, Math.min(ball.x, b.x + b.w));
        const ny = Math.max(b.y, Math.min(ball.y, b.y + b.h));
        if ((nx - ball.x) ** 2 + (ny - ball.y) ** 2 > r * r) continue;
        b.burn = Math.max(b.burn, 2);
        if (item(w, "lens")) b.brittle = Math.max(b.brittle, 2);
        damageBrick(w, b, 1, "aura", depth + 1);
      }
      break;
    }
    case "hex":
      if (target && target.hp > 0) target.brittle = Math.max(target.brittle, 4);
      break;
    case "turret": {
      const aim = nearestBrick(w, ball.x, ball.y);
      if (aim) bullet(w, ball.x, ball.y, cx(aim) - ball.x, cy(aim) - ball.y, power, depth);
      break;
    }
    case "ward":
      ball.shield = true;
      w.shots = w.shots.filter((s) => !s.enemy || Math.hypot(s.x - ball.x, s.y - ball.y) > 120);
      break;
    case "dash":
      ball.pierce = 0.7;
      break;
    case "charge":
      ball.doubleNext = true;
      break;
    case "swarm":
      for (const side of [-1, 1]) bullet(w, ball.x, ball.y, side, -0.4, Math.max(1, Math.ceil(power / 2)), depth, true);
      break;
  }
  emit(w, { type: "skill", id });
}

/** Something happened: every equipped skill listening for it may fire. */
function fire(w: World, trigger: Trigger, target: Brick | null, depth: number): void {
  if (depth >= MAX_DEPTH) return;
  for (const id of w.loadout.skills) {
    const def = SKILLS[id];
    if (def.trigger !== trigger || (w.cds[id] ?? 0) > 0) continue;
    // Burst only goes off on every fifth brick hit.
    if (id === "burst" && w.ball.hits % 5 !== 0) continue;
    w.cds[id] = def.cd;
    w.triggers += 1;
    cast(w, id, target, depth);
    // Echo: every third skill trigger happens twice.
    if (relic(w, "echo") && w.triggers % 3 === 0) cast(w, id, target, depth);
  }
}

// ------------------------------------------------------------------- input

/** Turn the ball towards a point. Costs one focus charge. */
export function deflect(w: World, tx: number, ty: number): boolean {
  const ball = w.ball;
  if (w.phase !== "play" || ball.focus < 1) return false;
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  if (Math.hypot(dx, dy) < 2) return false;
  ball.focus -= 1;
  setHeading(w, dx, dy);
  emit(w, { type: "deflect", x: ball.x, y: ball.y });
  fire(w, "deflect", null, 0);
  return true;
}

/** Keyboard deflect: turn in a direction. */
export function deflectDir(w: World, dx: number, dy: number): boolean {
  return deflect(w, w.ball.x + dx * 100, w.ball.y + dy * 100);
}

// -------------------------------------------------------------------- step

function hitBrick(w: World, b: Brick): void {
  const ball = w.ball;
  ball.hits += 1;
  w.stall = 0;
  let dmg = w.stats.power;
  if (relic(w, "momentum")) dmg += Math.min(3, ball.combo);
  ball.combo += 1;
  const crit = w.stats.crit > 0 && rand(w) < w.stats.crit;
  if (crit) dmg *= 2;
  if (ball.doubleNext) {
    ball.doubleNext = false;
    dmg *= 2;
  }
  if (b.kind === "thorn") {
    // Thorns bite back, unless the hull is spiked too.
    if (item(w, "spikes")) dmg += 1;
    else hurtBall(w, 1);
  }
  if (b.kind === "booster") {
    ball.boost = 2.5;
    ball.boostMul = 1.5;
  }
  const x = ball.x;
  const y = ball.y;
  const dealt = damageBrick(w, b, dmg, "hit");
  if (dealt > 0) emit(w, { type: "hit", x, y, dmg: dealt, crit });
  // Static field: stored wall bounces discharge on the next brick.
  if (relic(w, "static") && ball.charge >= 5) {
    ball.charge = 0;
    lightning(w, x, y, b.hp > 0 ? b : null, 4, w.stats.power, 1);
  }
  fire(w, "hit", b, 0);
}

function wallBounce(w: World, x: number, y: number): void {
  const ball = w.ball;
  ball.combo = 0;
  if (relic(w, "static")) ball.charge = Math.min(5, ball.charge + 1);
  emit(w, { type: "wall", x, y });
  fire(w, "wall", null, 0);
}

function collideBricks(w: World): void {
  const ball = w.ball;
  let best: Brick | null = null;
  let bestDepth = 0;
  let axis: "x" | "y" = "y";
  for (const b of w.bricks) {
    if (b.hp <= 0 || phasedOut(w, b)) continue;
    const nx = Math.max(b.x, Math.min(ball.x, b.x + b.w));
    const ny = Math.max(b.y, Math.min(ball.y, b.y + b.h));
    const dx = ball.x - nx;
    const dy = ball.y - ny;
    const d2 = dx * dx + dy * dy;
    if (d2 > BALL_R * BALL_R) continue;
    const depth = BALL_R - Math.sqrt(d2);
    if (!best || depth > bestDepth) {
      best = b;
      bestDepth = depth;
      if (d2 === 0) {
        const left = ball.x - b.x;
        const right = b.x + b.w - ball.x;
        const top = ball.y - b.y;
        const bottom = b.y + b.h - ball.y;
        axis = Math.min(left, right) < Math.min(top, bottom) ? "x" : "y";
      } else {
        axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      }
    }
  }
  if (!best) return;
  // Dash: pass through enemies, hurting each once on the way.
  const piercing = ball.pierce > 0 && isEnemy(best) && !best.boss;
  if (!piercing) {
    if (axis === "x") {
      const fromLeft = ball.x < best.x + best.w / 2;
      ball.vx = fromLeft ? -Math.abs(ball.vx) : Math.abs(ball.vx);
      ball.x = fromLeft ? best.x - BALL_R : best.x + best.w + BALL_R;
    } else {
      const fromTop = ball.y < best.y + best.h / 2;
      ball.vy = fromTop ? -Math.abs(ball.vy) : Math.abs(ball.vy);
      ball.y = fromTop ? best.y - BALL_R : best.y + best.h + BALL_R;
    }
  }
  if (!isEnemy(best)) {
    wallBounce(w, ball.x, ball.y);
    return;
  }
  if (piercing) {
    // One hit per brick while passing through.
    if (w.time - best.piercedAt < 0.25) return;
    best.piercedAt = w.time;
    hitBrick(w, best);
    return;
  }
  hitBrick(w, best);
}

function freeCellNear(w: World, b: Brick, below: boolean): { x: number; y: number } | null {
  const col = Math.round((cx(b) - LEFT - BRICK_W / 2) / (BRICK_W + GAP));
  const row = Math.round((b.y + b.h - cellY(0)) / (BRICK_H + GAP));
  const options: [number, number][] = below
    ? [[col, row], [col - 1, row], [col + 1, row], [col, row + 1]]
    : [[col - 1, row - 1], [col + 1, row - 1], [col, row], [col - 1, row], [col + 1, row]];
  for (const [c, r] of options) {
    if (c < 0 || c >= COLS || r < 0 || r > MAX_ROWS + 2) continue;
    const x = cellX(c);
    const y = cellY(r);
    const clash = w.bricks.some((o) => x < o.x + o.w && x + BRICK_W > o.x && y < o.y + o.h && y + BRICK_H > o.y);
    const onBall = Math.abs(w.ball.x - (x + BRICK_W / 2)) < BRICK_W / 2 + BALL_R + 4 && Math.abs(w.ball.y - (y + BRICK_H / 2)) < BRICK_H / 2 + BALL_R + 4;
    if (!clash && !onBall) return { x, y };
  }
  return null;
}

function bossAct(w: World, b: Brick): void {
  const ball = w.ball;
  if (b.boss === "bastion") {
    if (b.t <= 0) {
      b.t = b.phase === 2 ? 2.2 : 2.8;
      const dx = ball.x - cx(b);
      const dy = ball.y - (b.y + b.h);
      const a = Math.atan2(dy, dx);
      const spread = b.phase === 2 ? [-0.3, 0, 0.3] : [0];
      for (const off of spread) enemyShot(w, cx(b), b.y + b.h + 4, Math.cos(a + off), Math.sin(a + off));
    }
    // Turrets grow back at its sides.
    if (b.t2 <= 0) {
      b.t2 = 9;
      if (w.bricks.filter((o) => o.kind === "shooter").length < 2 && w.bricks.length < MAX_BRICKS) {
        for (const x of [b.x - BRICK_W - GAP, b.x + b.w + GAP]) {
          const clash = w.bricks.some((o) => x < o.x + o.w && x + BRICK_W > o.x && b.y < o.y + o.h && b.y + BRICK_H > o.y);
          if (!clash && x >= 0 && x + BRICK_W <= WORLD_W) addBrick(w, "shooter", x, b.y);
        }
      }
    }
  } else if (b.boss === "hive") {
    const nx = b.x + b.vx * DT;
    if (nx < LEFT || nx + b.w > WORLD_W - LEFT) b.vx = -b.vx;
    else b.x = nx;
    if (b.t <= 0) {
      b.t = b.phase === 2 ? 2.6 : 3.8;
      const minions = w.bricks.filter((o) => o.kind === "shard" || o.kind === "thorn").length;
      const spot = minions < 12 ? freeCellNear(w, b, true) : null;
      if (spot) addBrick(w, b.phase === 2 ? "thorn" : "shard", spot.x, spot.y);
    }
  } else if (b.boss === "storm") {
    if (b.t <= 0) {
      b.t = b.phase === 2 ? 3 : 4;
      // One strike always falls where the ball is.
      const cols = new Set<number>([Math.max(0, Math.min(COLS - 1, Math.floor((ball.x - LEFT) / (BRICK_W + GAP))))]);
      const want = b.phase === 2 ? 3 : 2;
      for (let guard = 0; guard < 12 && cols.size < want; guard += 1) cols.add(randInt(w, COLS));
      for (const c of cols) w.strikes.push({ x: cellX(c), w: BRICK_W, in: 1.2, dmg: 2 });
    }
  }
}

function brickAct(w: World, b: Brick): void {
  const ball = w.ball;
  if (b.burn > 0) {
    b.burn -= DT;
    b.burnTick -= DT;
    if (b.burnTick <= 0) {
      b.burnTick = 0.8;
      damageBrick(w, b, 1, "burn", MAX_DEPTH);
      if (b.hp <= 0) return;
    }
  } else {
    b.burnTick = 0;
  }
  if (b.brittle > 0) b.brittle -= DT;
  // Magnetism works whether the brick is shocked or not: it is what it is made of.
  if (b.kind === "magnet" || b.boss === "storm") {
    const dx = cx(b) - ball.x;
    const dy = cy(b) - ball.y;
    const d = Math.hypot(dx, dy);
    const reach = b.boss ? 230 : MAGNET_R;
    if (d < reach && d > 1) {
      // The storm core's second phase pushes instead of pulling.
      const sign = b.boss && b.phase === 2 ? -1 : 1;
      ball.vx += (sign * dx * MAGNET_PULL * DT) / d;
      ball.vy += (sign * dy * MAGNET_PULL * DT) / d;
    }
  }
  if (b.shock > 0) {
    b.shock -= DT;
    return;
  }
  if (b.kind === "mover") {
    const nx = b.x + b.vx * DT;
    const blocked =
      nx < LEFT ||
      nx + b.w > WORLD_W - LEFT ||
      w.bricks.some((o) => o !== b && o.hp > 0 && Math.abs(o.y - b.y) < 1 && nx < o.x + o.w + 1 && nx + b.w + 1 > o.x);
    if (blocked) b.vx = -b.vx;
    else b.x = nx;
    return;
  }
  b.t -= DT;
  b.t2 -= DT;
  if (b.boss) {
    bossAct(w, b);
    return;
  }
  if (b.t > 0) return;
  if (b.kind === "shooter") {
    b.t = Math.max(1.5, 2.9 - w.room * 0.04);
    enemyShot(w, cx(b), b.y + b.h + 3, ball.x - cx(b), ball.y - (b.y + b.h));
  } else if (b.kind === "mender") {
    b.t = 2;
    for (const o of w.bricks) {
      if (o !== b && isEnemy(o) && o.hp < o.maxHp && Math.hypot(cx(o) - cx(b), cy(o) - cy(b)) < 62) o.hp += 1;
    }
  } else if (b.kind === "spawner") {
    b.t = 6;
    const spot = w.bricks.length < MAX_BRICKS ? freeCellNear(w, b, false) : null;
    if (spot) addBrick(w, "plain", spot.x, spot.y);
  }
}

/** Advance the room by exactly one fixed step. */
export function step(w: World): void {
  if (w.phase !== "play") return;
  const ball = w.ball;
  const stats = w.stats;
  w.time += DT;
  w.stall += DT;
  ball.focus = Math.min(stats.focusMax, ball.focus + stats.focusRegen * DT);
  if (ball.invuln > 0) ball.invuln -= DT;
  if (ball.boost > 0) ball.boost -= DT;
  if (ball.pierce > 0) ball.pierce -= DT;
  for (const id of w.loadout.skills) {
    const left = w.cds[id];
    if (left != null && left > 0) w.cds[id] = left - DT;
  }
  fire(w, "timer", null, 0);

  for (const b of [...w.bricks]) {
    if (b.hp > 0 && isEnemy(b)) brickAct(w, b);
    if (w.phase !== "play") return;
  }

  // A room cannot stall: after a while the ball finds its own way to a brick.
  if (w.stall > STALL_SECONDS) {
    w.stall = 0;
    const aim = nearestBrick(w, ball.x, ball.y);
    if (aim) setHeading(w, cx(aim) - ball.x, cy(aim) - ball.y);
  }

  // Keep the speed constant and the path from going flat.
  const speed = ballSpeed(w);
  const len = Math.hypot(ball.vx, ball.vy) || 1;
  ball.vx = (ball.vx / len) * speed;
  ball.vy = (ball.vy / len) * speed;
  if (Math.abs(ball.vy) < speed * MIN_VY) {
    ball.vy = (ball.vy < 0 ? -1 : 1) * speed * MIN_VY;
    ball.vx = (ball.vx < 0 ? -1 : 1) * Math.sqrt(speed * speed - ball.vy * ball.vy);
  }
  ball.x += ball.vx * DT;
  ball.y += ball.vy * DT;

  if (ball.x < BALL_R) {
    ball.x = BALL_R;
    ball.vx = Math.abs(ball.vx);
    wallBounce(w, ball.x, ball.y);
  } else if (ball.x > WORLD_W - BALL_R) {
    ball.x = WORLD_W - BALL_R;
    ball.vx = -Math.abs(ball.vx);
    wallBounce(w, ball.x, ball.y);
  }
  if (ball.y < BALL_R) {
    ball.y = BALL_R;
    ball.vy = Math.abs(ball.vy);
    wallBounce(w, ball.x, ball.y);
  } else if (ball.y > WORLD_H - BALL_R) {
    // The abyss: it throws the ball back, at a price.
    ball.y = WORLD_H - BALL_R;
    ball.vy = -Math.abs(ball.vy);
    emit(w, { type: "abyss", x: ball.x });
    const cost = abyssDamage(w.room);
    hurtBall(w, relic(w, "abysswalker") ? Math.max(1, Math.floor(cost / 2)) : cost);
    if (w.phase !== "play") return;
  }

  // Ultra-bouncers kick the ball away, faster.
  for (const bumper of w.bumpers) {
    const dx = ball.x - bumper.x;
    const dy = ball.y - bumper.y;
    const d = Math.hypot(dx, dy);
    if (d >= bumper.r + BALL_R || d < 1e-6) continue;
    const nx = dx / d;
    const ny = dy / d;
    const dot = ball.vx * nx + ball.vy * ny;
    if (dot < 0) {
      ball.vx -= 2 * dot * nx;
      ball.vy -= 2 * dot * ny;
    }
    ball.x = bumper.x + nx * (bumper.r + BALL_R);
    ball.y = bumper.y + ny * (bumper.r + BALL_R);
    ball.boost = 1;
    ball.boostMul = 1.6;
    wallBounce(w, ball.x, ball.y);
  }

  collideBricks(w);
  if (w.phase !== "play") return;

  // Shots. Anything fired while these resolve (chains) lands in the fresh
  // list and flies from the next step.
  if (w.shots.length > 0) {
    const flying = w.shots;
    w.shots = [];
    const keep: Shot[] = [];
    for (const s of flying) {
      s.life -= DT;
      if (s.homing) {
        const aim = nearestBrick(w, s.x, s.y);
        if (aim) {
          const dx = cx(aim) - s.x;
          const dy = cy(aim) - s.y;
          const d = Math.hypot(dx, dy) || 1;
          const sp = Math.hypot(s.vx, s.vy);
          s.vx += ((dx / d) * sp - s.vx) * 6 * DT;
          s.vy += ((dy / d) * sp - s.vy) * 6 * DT;
        }
      }
      s.x += s.vx * DT;
      s.y += s.vy * DT;
      if (s.life <= 0 || s.x < 0 || s.x > WORLD_W || s.y < 0 || s.y > WORLD_H) continue;
      if (s.enemy) {
        if (Math.hypot(s.x - ball.x, s.y - ball.y) < BALL_R + 4) hurtBall(w, s.dmg);
        else keep.push(s);
        continue;
      }
      const hit = w.bricks.find((b) => b.hp > 0 && !phasedOut(w, b) && s.x >= b.x && s.x <= b.x + b.w && s.y >= b.y && s.y <= b.y + b.h);
      if (!hit) {
        keep.push(s);
        continue;
      }
      if (isEnemy(hit)) {
        damageBrick(w, hit, s.dmg, "bullet", s.depth);
        // Powder bag: bullets burst. Conductor: bullets carry a spark.
        if (item(w, "powder")) explode(w, s.x, s.y, 30, 1, s.depth + 1);
        if (item(w, "conductor")) lightning(w, s.x, s.y, hit.hp > 0 ? hit : null, 1, 1, s.depth + 1);
      }
    }
    w.shots = [...keep, ...w.shots].slice(0, MAX_SHOTS);
  }
  if (w.phase !== "play") return;

  // Telegraphed strikes land.
  if (w.strikes.length > 0) {
    for (const s of w.strikes) {
      s.in -= DT;
      if (s.in > 0) continue;
      emit(w, { type: "strike", x: s.x, w: s.w });
      if (ball.x + BALL_R > s.x && ball.x - BALL_R < s.x + s.w) hurtBall(w, s.dmg);
    }
    w.strikes = w.strikes.filter((s) => s.in > 0);
  }

  if (w.phase === "play" && !w.bricks.some(isEnemy)) {
    w.phase = "cleared";
    w.shots = [];
    w.strikes = [];
    addGold(w, 2 + Math.floor(w.room / 2));
    emit(w, { type: "cleared" });
  }
}

/**
 * Feed real elapsed time; runs as many fixed steps as fit and keeps the
 * remainder. Long gaps (window hidden) are clamped, not replayed.
 */
export function createStepper(): (w: World, elapsedSeconds: number) => number {
  let acc = 0;
  return (w, elapsedSeconds) => {
    acc += Math.min(0.1, Math.max(0, elapsedSeconds));
    let steps = 0;
    while (acc >= DT - 1e-9) {
      step(w);
      acc -= DT;
      steps += 1;
    }
    return steps;
  };
}

/** Does the loadout include this skill? (For the HUD.) */
export const hasSkill = skill;
