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

export type BrickKind = "normal" | "tough" | "solid";
export type Brick = { x: number; y: number; kind: BrickKind; hp: number };
export type Ball = { x: number; y: number; vx: number; vy: number };
export type PowerKind = "wide" | "multi" | "slow" | "life";
export type PowerUp = { x: number; y: number; kind: PowerKind };
export type Phase = "serve" | "play" | "cleared" | "over";

export type World = {
  level: number;
  lives: number;
  score: number;
  phase: Phase;
  paddleX: number;
  wideLeft: number;
  slowLeft: number;
  /** Player preference: gentler ball speed. */
  easy: boolean;
  balls: Ball[];
  bricks: Brick[];
  powerUps: PowerUp[];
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

export function paddleWidth(world: World): number {
  return world.wideLeft > 0 ? PADDLE_W_WIDE : PADDLE_W;
}

export function ballSpeed(world: World): number {
  const base = Math.min(MAX_SPEED, 300 + 14 * (world.level - 1));
  return base * (world.easy ? 0.75 : 1) * (world.slowLeft > 0 ? 0.7 : 1);
}

export function bricksFromRows(rows: string[]): Brick[] {
  const out: Brick[] = [];
  rows.forEach((row, r) => {
    for (let c = 0; c < COLS; c += 1) {
      const ch = row[c] ?? ".";
      if (ch === ".") continue;
      const kind: BrickKind = ch === "2" ? "tough" : ch === "#" ? "solid" : "normal";
      out.push({
        x: BRICK_LEFT + c * (BRICK_W + BRICK_GAP),
        y: BRICK_TOP + r * (BRICK_H + BRICK_GAP),
        kind,
        hp: kind === "tough" ? 2 : 1,
      });
    }
  });
  return out;
}

function loadLevel(world: World): void {
  const rows =
    world.level <= LEVELS.length
      ? LEVELS[world.level - 1]!
      : endlessLevel(world.level, () => nextRand(world));
  world.bricks = bricksFromRows(rows);
  world.powerUps = [];
  world.balls = [];
  world.wideLeft = 0;
  world.slowLeft = 0;
  world.phase = "serve";
}

export function createWorld(seed: number, easy = false): World {
  const world: World = {
    level: 1,
    lives: 3,
    score: 0,
    phase: "serve",
    paddleX: WORLD_W / 2,
    wideLeft: 0,
    slowLeft: 0,
    easy,
    balls: [],
    bricks: [],
    powerUps: [],
    rng: seed >>> 0,
  };
  loadLevel(world);
  return world;
}

/** Launch the ball from the paddle (serve), or start the next level. */
export function launch(world: World): void {
  if (world.phase === "cleared") {
    world.level += 1;
    loadLevel(world);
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

function hitBrick(world: World, ball: Ball): void {
  let best: Brick | null = null;
  let bestDepth = 0;
  let axis: "x" | "y" = "y";
  for (const b of world.bricks) {
    if (b.hp <= 0) continue;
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
  if (best.kind === "solid") return;
  best.hp -= 1;
  if (best.hp > 0) return;
  world.score += best.kind === "tough" ? 20 : 10;
  if (nextRand(world) < DROP_CHANCE) {
    const roll = nextRand(world);
    const kind: PowerKind =
      roll < 0.35 ? "wide" : roll < 0.65 ? "multi" : roll < 0.9 ? "slow" : "life";
    world.powerUps.push({ x: best.x + BRICK_W / 2, y: best.y + BRICK_H / 2, kind });
  }
}

function applyPower(world: World, kind: PowerKind): void {
  if (kind === "wide") world.wideLeft = POWER_SECONDS;
  else if (kind === "slow") world.slowLeft = POWER_SECONDS;
  else if (kind === "life") world.lives = Math.min(5, world.lives + 1);
  else {
    const extra: Ball[] = [];
    for (const b of world.balls) {
      if (world.balls.length + extra.length >= MAX_BALLS) break;
      const cos = Math.cos(0.45);
      const sin = Math.sin(0.45);
      extra.push({ x: b.x, y: b.y, vx: b.vx * cos - b.vy * sin, vy: b.vx * sin + b.vy * cos });
    }
    world.balls.push(...extra);
  }
}

/** Advance the world by exactly one fixed step. */
export function step(world: World, input: Input): void {
  // Paddle follows the pointer when there is one, else the keys.
  const half = paddleWidth(world) / 2;
  if (input.target != null) {
    const delta = input.target - world.paddleX;
    const max = PADDLE_SPEED * 2 * DT;
    world.paddleX += Math.max(-max, Math.min(max, delta));
  } else if (input.move !== 0) {
    world.paddleX += Math.sign(input.move) * PADDLE_SPEED * DT;
  }
  world.paddleX = Math.max(half, Math.min(WORLD_W - half, world.paddleX));

  if (world.phase !== "play") return;

  world.wideLeft = Math.max(0, world.wideLeft - DT);
  world.slowLeft = Math.max(0, world.slowLeft - DT);
  const speed = ballSpeed(world);

  for (const ball of world.balls) {
    setSpeed(ball, speed);
    ball.x += ball.vx * DT;
    ball.y += ball.vy * DT;
    if (ball.x < BALL_R) {
      ball.x = BALL_R;
      ball.vx = Math.abs(ball.vx);
    } else if (ball.x > WORLD_W - BALL_R) {
      ball.x = WORLD_W - BALL_R;
      ball.vx = -Math.abs(ball.vx);
    }
    if (ball.y < BALL_R) {
      ball.y = BALL_R;
      ball.vy = Math.abs(ball.vy);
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
    }
    hitBrick(world, ball);
  }

  world.balls = world.balls.filter((b) => b.y - BALL_R <= WORLD_H);

  for (const p of world.powerUps) p.y += POWER_FALL * DT;
  world.powerUps = world.powerUps.filter((p) => {
    const caught =
      p.y + POWER_SIZE / 2 >= PADDLE_Y &&
      p.y - POWER_SIZE / 2 <= PADDLE_Y + PADDLE_H &&
      Math.abs(p.x - world.paddleX) <= half + POWER_SIZE / 2;
    if (caught) {
      applyPower(world, p.kind);
      return false;
    }
    return p.y - POWER_SIZE <= WORLD_H;
  });

  if (!world.bricks.some((b) => b.kind !== "solid" && b.hp > 0)) {
    world.score += 100;
    world.balls = [];
    world.powerUps = [];
    world.phase = "cleared";
    return;
  }
  if (world.balls.length === 0) {
    world.lives -= 1;
    world.powerUps = [];
    world.wideLeft = 0;
    world.slowLeft = 0;
    world.phase = world.lives > 0 ? "serve" : "over";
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
