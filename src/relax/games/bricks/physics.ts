/**
 * Inkbreak (#133): pure, fixed-timestep physics for the brick-breaker.
 * The simulation always advances in DT steps, so ball speed is the same on
 * 60 Hz and 120 Hz displays; rendering just draws the latest state.
 */
import { LEVELS, endlessLevel } from "./levels";

export const WORLD_W = 480;
export const WORLD_H = 640;
export const DT = 1 / 120;
export const BALL_R = 6;
export const PADDLE_Y = 600;
export const PADDLE_H = 10;
export const PADDLE_W = 84;
export const PADDLE_W_WIDE = 128;
export const PADDLE_SPEED = 520;
export const MAX_SPEED = 520;
export const COLS = 10;
export const BRICK_W = 44;
export const BRICK_H = 18;
export const BRICK_GAP = 4;
export const BRICK_TOP = 56;
const BRICK_LEFT = (WORLD_W - (COLS * BRICK_W + (COLS - 1) * BRICK_GAP)) / 2;
const POWER_FALL = 150;
const POWER_SIZE = 16;
const POWER_SECONDS = 12;
const DROP_CHANCE = 0.14;
const MAX_BOUNCE_ANGLE = (62 * Math.PI) / 180;
const MAX_BALLS = 6;
const MAX_LIVES = 5;
const MAX_BOMBS = 3;
const MAX_EVENTS = 240;
const SHOT_SPEED = 660;
const SHOT_EVERY = 0.32;
const MOVING_SPEED = 36;
const MAGNET_PULL = 140;
export const PADDLE_W_SHRUNK = 56;
/** One-time safety floor (shield power-up). */
export const SHIELD_Y = WORLD_H - 8;
/** Fast ball may exceed MAX_SPEED by this factor, never more. */
export const FAST_CAP = 1.15;

/**
 * `explosive` damages its neighbours when it breaks, `carrier` always drops
 * a helpful power-up, `moving` slides along its row (#151).
 */
export type BrickKind = "normal" | "tough" | "solid" | "explosive" | "carrier" | "moving";
export type Brick = { x: number; y: number; kind: BrickKind; hp: number; vx?: number };
/** `stuck`: offset from the paddle centre while held by a sticky paddle. */
export type Ball = { x: number; y: number; vx: number; vy: number; stuck?: number | null };
export type TimedPower =
  | "wide"
  | "slow"
  | "laser"
  | "sticky"
  | "fire"
  | "heavy"
  | "magnet"
  | "fast"
  | "shrink"
  | "reverse"
  | "fog";
export type PowerKind = TimedPower | "multi" | "life" | "bomb" | "shield";
export type PowerUp = { x: number; y: number; kind: PowerKind };
export type Shot = { x: number; y: number };
export type Phase = "serve" | "play" | "cleared" | "over";

export const TIMED_POWERS: readonly TimedPower[] = [
  "wide", "slow", "laser", "sticky", "fire", "heavy", "magnet", "fast", "shrink", "reverse", "fog",
];
export const NEGATIVE_POWERS: readonly PowerKind[] = ["shrink", "reverse", "fog"];
/** Seconds a timed power-up lasts. Catching it again refreshes the timer. */
export const POWER_DURATION: Record<TimedPower, number> = {
  wide: POWER_SECONDS,
  slow: POWER_SECONDS,
  laser: POWER_SECONDS,
  sticky: POWER_SECONDS,
  fire: 6,
  heavy: POWER_SECONDS,
  magnet: POWER_SECONDS,
  fast: POWER_SECONDS,
  shrink: 8,
  reverse: 8,
  fog: 8,
};

/**
 * What happened during the steps since the last `drainEvents`. Read-only
 * for the renderer (liquid background, particles); never feeds back into
 * the simulation.
 */
export type GameEvent =
  | { type: "bounce"; x: number; y: number; surface: "wall" | "paddle" | "shield" }
  | { type: "brickHit"; x: number; y: number; kind: BrickKind }
  | { type: "brickBroken"; x: number; y: number; kind: BrickKind; combo: number }
  | { type: "explosion"; x: number; y: number }
  | { type: "powerCollected"; x: number; y: number; kind: PowerKind }
  | { type: "shot"; x: number; y: number }
  | { type: "levelCleared" }
  | { type: "lifeLost" };

export type World = {
  level: number;
  lives: number;
  score: number;
  phase: Phase;
  paddleX: number;
  /** Seconds left per timed power-up (0 = inactive). */
  timers: Record<TimedPower, number>;
  /** Bomb charges: the next brick a ball hits explodes. */
  bombs: number;
  shield: boolean;
  /** Bricks broken since the ball last touched the paddle. */
  combo: number;
  laserCooldown: number;
  /** Player preference: gentler ball speed. */
  easy: boolean;
  balls: Ball[];
  bricks: Brick[];
  powerUps: PowerUp[];
  shots: Shot[];
  events: GameEvent[];
  rng: number;
};

export type Input = {
  /** Keyboard: -1 left, 1 right, 0 none. */
  move: number;
  /** Pointer: desired paddle centre in world units, or null. */
  target: number | null;
};

function nextRand(world: World): number {
  world.rng = (world.rng + 0x6d2b79f5) >>> 0;
  let t = world.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function emit(world: World, event: GameEvent): void {
  if (world.events.length >= MAX_EVENTS) world.events.shift();
  world.events.push(event);
}

/** Take the events gathered so far (renderer side). */
export function drainEvents(world: World): GameEvent[] {
  if (world.events.length === 0) return [];
  const out = world.events;
  world.events = [];
  return out;
}

function noTimers(): Record<TimedPower, number> {
  return { wide: 0, slow: 0, laser: 0, sticky: 0, fire: 0, heavy: 0, magnet: 0, fast: 0, shrink: 0, reverse: 0, fog: 0 };
}

export function paddleWidth(world: World): number {
  if (world.timers.shrink > 0) return PADDLE_W_SHRUNK;
  return world.timers.wide > 0 ? PADDLE_W_WIDE : PADDLE_W;
}

export function ballSpeed(world: World): number {
  const base = Math.min(MAX_SPEED, 300 + 14 * (world.level - 1));
  const speed =
    base *
    (world.easy ? 0.75 : 1) *
    (world.timers.slow > 0 ? 0.7 : 1) *
    (world.timers.fast > 0 ? 1.25 : 1);
  return Math.min(MAX_SPEED * FAST_CAP, speed);
}

/** Score multiplier for the n-th brick broken without touching the paddle. */
export function comboMultiplier(combo: number): number {
  return Math.min(5, 1 + Math.floor(Math.max(0, combo) / 4));
}

export function scoreMultiplier(world: World): number {
  return comboMultiplier(world.combo) * (world.timers.fast > 0 ? 2 : 1);
}

function brickHp(kind: BrickKind): number {
  return kind === "tough" || kind === "moving" ? 2 : 1;
}

const BRICK_CHARS: Record<string, BrickKind> = {
  "1": "normal",
  "2": "tough",
  "#": "solid",
  "*": "explosive",
  "+": "carrier",
  "~": "moving",
};

export function bricksFromRows(rows: string[]): Brick[] {
  const out: Brick[] = [];
  rows.forEach((row, r) => {
    for (let c = 0; c < COLS; c += 1) {
      const kind = BRICK_CHARS[row[c] ?? "."];
      if (!kind) continue;
      const brick: Brick = {
        x: BRICK_LEFT + c * (BRICK_W + BRICK_GAP),
        y: BRICK_TOP + r * (BRICK_H + BRICK_GAP),
        kind,
        hp: brickHp(kind),
      };
      // Alternate the starting direction so neighbours don't move in lockstep.
      if (kind === "moving") brick.vx = (r + c) % 2 === 0 ? MOVING_SPEED : -MOVING_SPEED;
      out.push(brick);
    }
  });
  return out;
}

function resetRun(world: World): void {
  world.timers = noTimers();
  world.bombs = 0;
  world.shield = false;
  world.combo = 0;
  world.laserCooldown = 0;
  world.powerUps = [];
  world.shots = [];
}

function loadLevel(world: World): void {
  const rows =
    world.level <= LEVELS.length
      ? LEVELS[world.level - 1]!
      : endlessLevel(world.level, () => nextRand(world));
  world.bricks = bricksFromRows(rows);
  world.balls = [];
  resetRun(world);
  world.phase = "serve";
}

export function createWorld(seed: number, easy = false): World {
  const world: World = {
    level: 1,
    lives: 3,
    score: 0,
    phase: "serve",
    paddleX: WORLD_W / 2,
    timers: noTimers(),
    bombs: 0,
    shield: false,
    combo: 0,
    laserCooldown: 0,
    easy,
    balls: [],
    bricks: [],
    powerUps: [],
    shots: [],
    events: [],
    rng: seed >>> 0,
  };
  loadLevel(world);
  return world;
}

function releaseStuck(world: World): void {
  const half = paddleWidth(world) / 2;
  const speed = ballSpeed(world);
  for (const ball of world.balls) {
    if (ball.stuck == null) continue;
    const rel = Math.max(-1, Math.min(1, ball.stuck / half));
    const angle = rel * MAX_BOUNCE_ANGLE;
    ball.vx = speed * Math.sin(angle);
    ball.vy = -speed * Math.cos(angle);
    ball.stuck = null;
  }
}

/**
 * Launch the ball from the paddle (serve), start the next level, or release
 * balls held by a sticky paddle.
 */
export function launch(world: World): void {
  if (world.phase === "cleared") {
    world.level += 1;
    loadLevel(world);
    return;
  }
  if (world.phase === "play") {
    releaseStuck(world);
    return;
  }
  if (world.phase !== "serve") return;
  const speed = ballSpeed(world);
  const angle = (nextRand(world) - 0.5) * 0.6;
  world.balls = [
    {
      x: world.paddleX,
      y: PADDLE_Y - BALL_R - 1,
      vx: speed * Math.sin(angle),
      vy: -speed * Math.cos(angle),
    },
  ];
  world.phase = "play";
}

function setSpeed(ball: Ball, speed: number): void {
  const len = Math.hypot(ball.vx, ball.vy) || 1;
  ball.vx = (ball.vx / len) * speed;
  ball.vy = (ball.vy / len) * speed;
  // Keep the ball from skimming sideways forever.
  const minVy = speed * 0.25;
  if (Math.abs(ball.vy) < minVy) {
    ball.vy = (ball.vy < 0 ? -1 : 1) * minVy;
    const vx = Math.sqrt(Math.max(0, speed * speed - minVy * minVy));
    ball.vx = (ball.vx < 0 ? -1 : 1) * vx;
  }
}

/** Weighted power-up choices right now; useless ones are left out. */
export function dropTable(world: World, helpfulOnly = false): { kind: PowerKind; weight: number }[] {
  const table: { kind: PowerKind; weight: number }[] = [
    { kind: "wide", weight: 10 },
    { kind: "multi", weight: world.balls.length >= MAX_BALLS ? 0 : 9 },
    { kind: "slow", weight: 8 },
    { kind: "life", weight: world.lives >= MAX_LIVES ? 0 : 3 },
    { kind: "laser", weight: 7 },
    { kind: "sticky", weight: 5 },
    { kind: "fire", weight: 5 },
    { kind: "heavy", weight: 6 },
    { kind: "bomb", weight: world.bombs >= MAX_BOMBS ? 0 : 6 },
    { kind: "shield", weight: world.shield ? 0 : 5 },
    { kind: "magnet", weight: 5 },
    { kind: "fast", weight: 5 },
  ];
  if (!helpfulOnly) {
    // Hindrances get a little more common as levels go by.
    const bad = Math.min(5, 1 + 0.4 * (world.level - 1));
    for (const kind of NEGATIVE_POWERS) table.push({ kind, weight: bad });
  }
  return table.filter((e) => e.weight > 0);
}

function maybeDrop(world: World, brick: Brick): void {
  const carrier = brick.kind === "carrier";
  const chance = carrier ? 1 : Math.min(0.22, DROP_CHANCE + 0.004 * (world.level - 1));
  if (nextRand(world) >= chance) return;
  const table = dropTable(world, carrier);
  const total = table.reduce((n, e) => n + e.weight, 0);
  let roll = nextRand(world) * total;
  let kind = table[table.length - 1]!.kind;
  for (const e of table) {
    roll -= e.weight;
    if (roll < 0) {
      kind = e.kind;
      break;
    }
  }
  world.powerUps.push({ x: brick.x + BRICK_W / 2, y: brick.y + BRICK_H / 2, kind });
}

const BRICK_SCORE: Record<BrickKind, number> = {
  normal: 10,
  tough: 20,
  solid: 0,
  explosive: 15,
  carrier: 15,
  moving: 20,
};

function explode(world: World, cx: number, cy: number): void {
  emit(world, { type: "explosion", x: cx, y: cy });
  for (const b of world.bricks) {
    if (b.hp <= 0) continue;
    const dx = Math.abs(b.x + BRICK_W / 2 - cx);
    const dy = Math.abs(b.y + BRICK_H / 2 - cy);
    if (dx <= BRICK_W + BRICK_GAP + 1 && dy <= BRICK_H + BRICK_GAP + 1) damage(world, b, 1);
  }
}

function damage(world: World, brick: Brick, amount: number): void {
  if (brick.kind === "solid" || brick.hp <= 0) return;
  const cx = brick.x + BRICK_W / 2;
  const cy = brick.y + BRICK_H / 2;
  brick.hp -= amount;
  if (brick.hp > 0) {
    emit(world, { type: "brickHit", x: cx, y: cy, kind: brick.kind });
    return;
  }
  brick.hp = 0;
  world.combo += 1;
  world.score += BRICK_SCORE[brick.kind] * scoreMultiplier(world);
  emit(world, { type: "brickBroken", x: cx, y: cy, kind: brick.kind, combo: world.combo });
  maybeDrop(world, brick);
  if (brick.kind === "explosive") explode(world, cx, cy);
}

function touches(ball: Ball, b: Brick): number {
  const nx = Math.max(b.x, Math.min(ball.x, b.x + BRICK_W));
  const ny = Math.max(b.y, Math.min(ball.y, b.y + BRICK_H));
  const dx = ball.x - nx;
  const dy = ball.y - ny;
  return dx * dx + dy * dy;
}

function hitBrick(world: World, ball: Ball): void {
  const fire = world.timers.fire > 0;
  if (fire) {
    // Fireball: burns through breakable bricks without bouncing.
    for (const b of world.bricks) {
      if (b.hp > 0 && b.kind !== "solid" && touches(ball, b) <= BALL_R * BALL_R) damage(world, b, 99);
    }
  }
  let best: Brick | null = null;
  let bestDepth = 0;
  let axis: "x" | "y" = "y";
  for (const b of world.bricks) {
    if (b.hp <= 0) continue;
    if (fire && b.kind !== "solid") continue;
    const nx = Math.max(b.x, Math.min(ball.x, b.x + BRICK_W));
    const ny = Math.max(b.y, Math.min(ball.y, b.y + BRICK_H));
    const dx = ball.x - nx;
    const dy = ball.y - ny;
    const d2 = dx * dx + dy * dy;
    if (d2 > BALL_R * BALL_R) continue;
    const depth = BALL_R - Math.sqrt(d2);
    if (!best || depth > bestDepth) {
      best = b;
      bestDepth = depth;
      if (d2 === 0) {
        // Centre inside the brick: leave by the nearest face.
        const left = ball.x - b.x;
        const right = b.x + BRICK_W - ball.x;
        const top = ball.y - b.y;
        const bottom = b.y + BRICK_H - ball.y;
        axis = Math.min(left, right) < Math.min(top, bottom) ? "x" : "y";
      } else {
        axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      }
    }
  }
  if (!best) return;
  if (axis === "x") {
    const fromLeft = ball.x < best.x + BRICK_W / 2;
    ball.vx = fromLeft ? -Math.abs(ball.vx) : Math.abs(ball.vx);
    ball.x = fromLeft ? best.x - BALL_R : best.x + BRICK_W + BALL_R;
  } else {
    const fromTop = ball.y < best.y + BRICK_H / 2;
    ball.vy = fromTop ? -Math.abs(ball.vy) : Math.abs(ball.vy);
    ball.y = fromTop ? best.y - BALL_R : best.y + BRICK_H + BALL_R;
  }
  if (best.kind === "solid") {
    emit(world, { type: "bounce", x: ball.x, y: ball.y, surface: "wall" });
    return;
  }
  if (world.bombs > 0) {
    world.bombs -= 1;
    const cx = best.x + BRICK_W / 2;
    const cy = best.y + BRICK_H / 2;
    damage(world, best, 99);
    explode(world, cx, cy);
    return;
  }
  damage(world, best, world.timers.heavy > 0 ? 2 : 1);
}

function applyPower(world: World, kind: PowerKind): void {
  switch (kind) {
    case "multi": {
      const extra: Ball[] = [];
      for (const b of world.balls) {
        if (world.balls.length + extra.length >= MAX_BALLS) break;
        const cos = Math.cos(0.45);
        const sin = Math.sin(0.45);
        extra.push({ x: b.x, y: b.y, vx: b.vx * cos - b.vy * sin, vy: b.vx * sin + b.vy * cos, stuck: b.stuck ?? null });
      }
      world.balls.push(...extra);
      return;
    }
    case "life":
      world.lives = Math.min(MAX_LIVES, world.lives + 1);
      return;
    case "bomb":
      world.bombs = Math.min(MAX_BOMBS, world.bombs + 1);
      return;
    case "shield":
      world.shield = true;
      return;
    default:
      world.timers[kind] = POWER_DURATION[kind];
      // Opposites cancel instead of stacking.
      if (kind === "wide") world.timers.shrink = 0;
      else if (kind === "shrink") world.timers.wide = 0;
      else if (kind === "slow") world.timers.fast = 0;
      else if (kind === "fast") world.timers.slow = 0;
  }
}

function moveBricks(world: World): void {
  for (const b of world.bricks) {
    if (b.kind !== "moving" || b.hp <= 0 || !b.vx) continue;
    const nx = b.x + b.vx * DT;
    let blocked = nx < BRICK_LEFT || nx + BRICK_W > WORLD_W - BRICK_LEFT;
    if (!blocked) {
      for (const o of world.bricks) {
        if (o === b || o.hp <= 0 || Math.abs(o.y - b.y) > 1) continue;
        if (nx < o.x + BRICK_W + 1 && nx + BRICK_W + 1 > o.x) {
          blocked = true;
          break;
        }
      }
    }
    if (blocked) b.vx = -b.vx;
    else b.x = nx;
  }
}

/** Advance the world by exactly one fixed step. */
export function step(world: World, input: Input): void {
  // Paddle follows the pointer when there is one, else the keys.
  const half = paddleWidth(world) / 2;
  const reversed = world.timers.reverse > 0;
  if (input.target != null) {
    const target = reversed ? WORLD_W - input.target : input.target;
    const delta = target - world.paddleX;
    const max = PADDLE_SPEED * 2 * DT;
    world.paddleX += Math.max(-max, Math.min(max, delta));
  } else if (input.move !== 0) {
    world.paddleX += Math.sign(input.move) * (reversed ? -1 : 1) * PADDLE_SPEED * DT;
  }
  world.paddleX = Math.max(half, Math.min(WORLD_W - half, world.paddleX));

  if (world.phase !== "play") return;

  const wasSticky = world.timers.sticky > 0;
  for (const k of TIMED_POWERS) world.timers[k] = Math.max(0, world.timers[k] - DT);
  if (wasSticky && world.timers.sticky <= 0) releaseStuck(world);
  const speed = ballSpeed(world);

  moveBricks(world);

  for (const ball of world.balls) {
    if (ball.stuck != null) {
      ball.stuck = Math.max(-half, Math.min(half, ball.stuck));
      ball.x = world.paddleX + ball.stuck;
      ball.y = PADDLE_Y - BALL_R;
      continue;
    }
    setSpeed(ball, speed);
    ball.x += ball.vx * DT;
    ball.y += ball.vy * DT;
    if (ball.x < BALL_R) {
      ball.x = BALL_R;
      ball.vx = Math.abs(ball.vx);
      emit(world, { type: "bounce", x: ball.x, y: ball.y, surface: "wall" });
    } else if (ball.x > WORLD_W - BALL_R) {
      ball.x = WORLD_W - BALL_R;
      ball.vx = -Math.abs(ball.vx);
      emit(world, { type: "bounce", x: ball.x, y: ball.y, surface: "wall" });
    }
    if (ball.y < BALL_R) {
      ball.y = BALL_R;
      ball.vy = Math.abs(ball.vy);
      emit(world, { type: "bounce", x: ball.x, y: ball.y, surface: "wall" });
    }
    // Paddle: only when moving down and crossing its top face.
    if (
      ball.vy > 0 &&
      ball.y + BALL_R >= PADDLE_Y &&
      ball.y - BALL_R <= PADDLE_Y + PADDLE_H &&
      ball.x >= world.paddleX - half - BALL_R &&
      ball.x <= world.paddleX + half + BALL_R
    ) {
      const rel = Math.max(-1, Math.min(1, (ball.x - world.paddleX) / half));
      const angle = rel * MAX_BOUNCE_ANGLE;
      ball.vx = speed * Math.sin(angle);
      ball.vy = -speed * Math.cos(angle);
      ball.y = PADDLE_Y - BALL_R;
      world.combo = 0;
      if (world.timers.sticky > 0) ball.stuck = rel * half;
      emit(world, { type: "bounce", x: ball.x, y: ball.y, surface: "paddle" });
    } else if (world.shield && ball.vy > 0 && ball.y + BALL_R >= SHIELD_Y) {
      ball.y = SHIELD_Y - BALL_R;
      ball.vy = -Math.abs(ball.vy);
      world.shield = false;
      emit(world, { type: "bounce", x: ball.x, y: ball.y, surface: "shield" });
    }
    hitBrick(world, ball);
  }

  world.balls = world.balls.filter((b) => b.y - BALL_R <= WORLD_H);

  // Laser: the paddle fires a pair of shots while the timer runs.
  world.laserCooldown = Math.max(0, world.laserCooldown - DT);
  if (world.timers.laser > 0 && world.laserCooldown <= 0) {
    world.laserCooldown = SHOT_EVERY;
    const off = Math.max(6, half - 6);
    world.shots.push({ x: world.paddleX - off, y: PADDLE_Y }, { x: world.paddleX + off, y: PADDLE_Y });
    emit(world, { type: "shot", x: world.paddleX, y: PADDLE_Y });
  }
  if (world.shots.length > 0) {
    world.shots = world.shots.filter((shot) => {
      shot.y -= SHOT_SPEED * DT;
      if (shot.y < 0) return false;
      for (const b of world.bricks) {
        if (b.hp <= 0) continue;
        if (shot.x >= b.x && shot.x <= b.x + BRICK_W && shot.y >= b.y && shot.y <= b.y + BRICK_H) {
          damage(world, b, 1);
          return false;
        }
      }
      return true;
    });
  }

  const magnet = world.timers.magnet > 0;
  for (const p of world.powerUps) {
    p.y += POWER_FALL * DT;
    if (magnet) {
      const d = world.paddleX - p.x;
      p.x += Math.sign(d) * Math.min(Math.abs(d), MAGNET_PULL * DT);
    }
  }
  world.powerUps = world.powerUps.filter((p) => {
    const caught =
      p.y + POWER_SIZE / 2 >= PADDLE_Y &&
      p.y - POWER_SIZE / 2 <= PADDLE_Y + PADDLE_H &&
      Math.abs(p.x - world.paddleX) <= half + POWER_SIZE / 2;
    if (caught) {
      applyPower(world, p.kind);
      emit(world, { type: "powerCollected", x: p.x, y: p.y, kind: p.kind });
      return false;
    }
    return p.y - POWER_SIZE <= WORLD_H;
  });

  if (!world.bricks.some((b) => b.kind !== "solid" && b.hp > 0)) {
    world.score += 100;
    world.balls = [];
    resetRun(world);
    world.phase = "cleared";
    emit(world, { type: "levelCleared" });
    return;
  }
  if (world.balls.length === 0) {
    world.lives -= 1;
    resetRun(world);
    world.phase = world.lives > 0 ? "serve" : "over";
    emit(world, { type: "lifeLost" });
  }
}

/**
 * Feed real elapsed time; runs as many fixed steps as fit and keeps the
 * remainder. Long gaps (tab hidden, debugger) are clamped, not replayed.
 */
export function createStepper(): (world: World, elapsedSeconds: number, input: Input) => number {
  let acc = 0;
  return (world, elapsedSeconds, input) => {
    acc += Math.min(0.1, Math.max(0, elapsedSeconds));
    let steps = 0;
    while (acc >= DT - 1e-9) {
      step(world, input);
      acc -= DT;
      steps += 1;
    }
    return steps;
  };
}

export const POWER_UP_SIZE = POWER_SIZE;
