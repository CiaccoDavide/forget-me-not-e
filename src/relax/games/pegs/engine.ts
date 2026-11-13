/**
 * Inkfall (#178): a calm peg-board. A ball is dropped from the top, bounces
 * down through a field of pegs and leaves at the bottom. Pegs it touched
 * light up and clear when the shot is over. Clear every goal peg to finish
 * the board.
 *
 * Pure and deterministic: the same board and the same shots, at the same
 * steps, always give the same result. Fixed timestep; at top speed a ball
 * moves less than a peg's radius per step, so it cannot pass through one.
 */

export const WORLD_W = 480;
export const WORLD_H = 640;
export const DT = 1 / 120;
export const BALL_R = 6;
export const PEG_R = 7;
export const BUMPER_R = 14;
export const LAUNCH_X = WORLD_W / 2;
export const LAUNCH_Y = 34;
export const LAUNCH_SPEED = 420;
export const MAX_AIM = 1.3;
export const MAX_SPEED = 780;
export const GRAVITY = 620;
export const CATCH_Y = 610;
const CATCH_W = 78;
const CATCH_WIDE = 136;
/** A lit peg hit this often in one shot clears at once, so nothing can rest on it. */
const HITS_TO_CLEAR = 6;

export const POWER_IDS = ["split", "bloom", "guide", "heavy", "wide", "magnet", "extra", "drift"] as const;
export type PowerId = (typeof POWER_IDS)[number];
export type PegKind = "peg" | "goal" | "power" | "bumper";

export type Motion =
  | { type: "orbit"; cx: number; cy: number; rad: number; speed: number; phase: number }
  | { type: "slide"; range: number; speed: number; phase: number };

export type PegSpec = {
  id: number;
  x: number;
  y: number;
  kind: PegKind;
  power: PowerId | null;
  /** The pattern it belongs to; clearing a whole pattern earns a bonus. */
  group: number;
  motion: Motion | null;
};

export type Board = { seed: number; difficulty: number; pegs: PegSpec[]; balls: number };

export type Peg = PegSpec & { r: number; bx: number; by: number; lit: boolean; hits: number };

export type Ball = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds left of ploughing through pegs. */
  heavy: number;
  drift: boolean;
  magnet: boolean;
  age: number;
  /** Where this ball last lit a peg, and whether it has touched nothing since. */
  lastX: number;
  lastY: number;
  clean: boolean;
};

export type BonusId = "chain" | "bank" | "save" | "lastGoal" | "group" | "spare";

export type Ev =
  | { type: "light"; x: number; y: number; kind: PegKind; chain: number; pts: number }
  | { type: "bounce"; x: number; y: number; speed: number }
  | { type: "power"; id: PowerId; x: number; y: number }
  | { type: "bonus"; id: BonusId; pts: number; x: number; y: number }
  | { type: "pop"; x: number; y: number; kind: PegKind }
  | { type: "catch"; x: number }
  | { type: "lost"; x: number }
  | { type: "shotEnd"; chain: number }
  | { type: "lastGoal"; x: number; y: number };

export type World = {
  seed: number;
  difficulty: number;
  phase: "aim" | "fly" | "won" | "over";
  time: number;
  pegs: Peg[];
  balls: Ball[];
  ballsLeft: number;
  score: number;
  goalsLeft: number;
  /** Pegs lit by the shot in flight. */
  chain: number;
  /** Shots left with a wide catcher, and whether the next preview is long. */
  wideShots: number;
  guide: boolean;
  /** Seconds of slow motion left after the last goal peg. */
  slowmo: number;
  /** Pattern groups already paid out. */
  groupsDone: number[];
  shots: number;
  /** Some lit peg has been hit often enough to clear before the shot ends. */
  worn: boolean;
  events: Ev[];
};

export const clampAim = (a: number): number => Math.max(-MAX_AIM, Math.min(MAX_AIM, a));
export const catcherX = (time: number): number => WORLD_W / 2 + 168 * Math.sin(time * 0.85);
export const catcherWidth = (w: Pick<World, "wideShots">): number => (w.wideShots > 0 ? CATCH_WIDE : CATCH_W);
/** Points for each peg grow as the chain does. */
export const chainMult = (chain: number): number => 1 + Math.floor(chain / 5);
const BASE_PTS: Record<PegKind, number> = { peg: 10, goal: 50, power: 30, bumper: 0 };

function place(p: Peg, time: number): void {
  const m = p.motion;
  if (!m) return;
  if (m.type === "orbit") {
    p.x = m.cx + m.rad * Math.cos(m.phase + m.speed * time);
    p.y = m.cy + m.rad * Math.sin(m.phase + m.speed * time);
  } else p.x = p.bx + m.range * Math.sin(m.phase + m.speed * time);
}

export type Carry = { ballsLeft?: number; score?: number; cleared?: number[]; wideShots?: number; guide?: boolean };

export function createWorld(board: Board, carry: Carry = {}): World {
  const gone = new Set(carry.cleared ?? []);
  const pegs = board.pegs
    .filter((p) => !gone.has(p.id))
    .map((p): Peg => ({ ...p, r: p.kind === "bumper" ? BUMPER_R : PEG_R, bx: p.x, by: p.y, lit: false, hits: 0 }));
  for (const p of pegs) place(p, 0);
  const w: World = {
    seed: board.seed,
    difficulty: board.difficulty,
    phase: "aim",
    time: 0,
    pegs,
    balls: [],
    ballsLeft: carry.ballsLeft ?? board.balls,
    score: carry.score ?? 0,
    goalsLeft: pegs.filter((p) => p.kind === "goal").length,
    chain: 0,
    wideShots: carry.wideShots ?? 0,
    guide: carry.guide === true,
    slowmo: 0,
    groupsDone: [],
    shots: 0,
    worn: false,
    events: [],
  };
  // Groups emptied before a save was made are not paid again.
  w.groupsDone = groupsOf(board.pegs).filter((g) => !pegs.some((p) => p.group === g && p.kind !== "bumper"));
  if (w.goalsLeft === 0) w.phase = "won";
  else if (w.ballsLeft <= 0) w.phase = "over";
  return w;
}

const groupsOf = (pegs: readonly PegSpec[]): number[] => [...new Set(pegs.filter((p) => p.kind !== "bumper").map((p) => p.group))];

function newBall(x: number, y: number, vx: number, vy: number): Ball {
  return { x, y, vx, vy, heavy: 0, drift: false, magnet: false, age: 0, lastX: 0, lastY: 0, clean: false };
}

/** Release a ball at an angle from straight down (positive = to the right). */
export function shoot(w: World, angle: number): boolean {
  if (w.phase !== "aim" || w.ballsLeft <= 0) return false;
  const a = clampAim(angle);
  w.ballsLeft -= 1;
  w.shots += 1;
  w.chain = 0;
  w.guide = false;
  w.balls.push(newBall(LAUNCH_X + Math.sin(a) * 16, LAUNCH_Y + Math.cos(a) * 16, Math.sin(a) * LAUNCH_SPEED, Math.cos(a) * LAUNCH_SPEED));
  w.phase = "fly";
  return true;
}

function bonus(w: World, id: BonusId, pts: number, x: number, y: number): void {
  w.score += pts;
  w.events.push({ type: "bonus", id, pts, x, y });
}

function applyPower(w: World, ball: Ball | null, peg: Peg): void {
  const id = peg.power;
  if (!id) return;
  w.events.push({ type: "power", id, x: peg.x, y: peg.y });
  switch (id) {
    case "split":
      if (ball && w.balls.length < 6) {
        const twin = newBall(ball.x, ball.y, -ball.vx - 40, ball.vy);
        twin.drift = ball.drift;
        twin.magnet = ball.magnet;
        w.balls.push(twin);
      }
      break;
    case "bloom":
      for (const o of w.pegs) {
        if (o !== peg && !o.lit && o.kind !== "bumper" && Math.hypot(o.x - peg.x, o.y - peg.y) <= 72) light(w, null, o);
      }
      break;
    case "guide":
      w.guide = true;
      break;
    case "heavy":
      if (ball) ball.heavy = 1.1;
      break;
    case "wide":
      // Counted down when a shot ends, this one included.
      w.wideShots = 4;
      break;
    case "magnet":
      for (const b of w.balls) b.magnet = true;
      break;
    case "extra":
      w.ballsLeft += 1;
      break;
    case "drift":
      for (const b of w.balls) b.drift = true;
      break;
  }
}

function light(w: World, ball: Ball | null, peg: Peg): void {
  peg.lit = true;
  w.chain += 1;
  const pts = BASE_PTS[peg.kind] * chainMult(w.chain);
  w.score += pts;
  w.events.push({ type: "light", x: peg.x, y: peg.y, kind: peg.kind, chain: w.chain, pts });
  if (ball) {
    // A far bank: two pegs lit far apart with nothing touched in between.
    if (ball.clean && Math.hypot(peg.x - ball.lastX, peg.y - ball.lastY) > 220) bonus(w, "bank", 150, peg.x, peg.y);
    ball.lastX = peg.x;
    ball.lastY = peg.y;
    ball.clean = true;
  }
  if (peg.kind === "goal") {
    w.goalsLeft -= 1;
    if (w.goalsLeft === 0) {
      bonus(w, "lastGoal", 500, peg.x, peg.y);
      w.slowmo = 1.2;
      w.events.push({ type: "lastGoal", x: peg.x, y: peg.y });
    }
  }
  if (peg.kind === "power") applyPower(w, ball, peg);
}

function touch(w: World, ball: Ball, peg: Peg): void {
  if (peg.kind === "bumper") {
    ball.clean = false;
    return;
  }
  peg.hits += 1;
  if (peg.hits >= HITS_TO_CLEAR) w.worn = true;
  if (!peg.lit) light(w, ball, peg);
  else ball.clean = false;
}

function pop(w: World, keep: (p: Peg) => boolean): void {
  w.pegs = w.pegs.filter((p) => {
    if (keep(p)) return true;
    w.events.push({ type: "pop", x: p.x, y: p.y, kind: p.kind });
    return false;
  });
}

/** A pattern cleared whole pays out once. */
function payGroups(w: World, all: readonly number[]): void {
  for (const g of all) {
    if (w.groupsDone.includes(g) || w.pegs.some((p) => p.group === g && p.kind !== "bumper")) continue;
    w.groupsDone.push(g);
    bonus(w, "group", 300, WORLD_W / 2, WORLD_H / 2);
  }
}

function endShot(w: World): void {
  const groups = [...new Set(w.pegs.filter((p) => p.kind !== "bumper").map((p) => p.group))];
  pop(w, (p) => !p.lit);
  payGroups(w, groups);
  if (w.chain >= 18) bonus(w, "chain", 600, WORLD_W / 2, WORLD_H / 2 - 30);
  else if (w.chain >= 10) bonus(w, "chain", 250, WORLD_W / 2, WORLD_H / 2 - 30);
  w.events.push({ type: "shotEnd", chain: w.chain });
  if (w.wideShots > 0) w.wideShots -= 1;
  if (w.goalsLeft === 0) {
    // Balls not needed become points.
    if (w.ballsLeft > 0) bonus(w, "spare", 300 * w.ballsLeft, WORLD_W / 2, WORLD_H / 2 + 30);
    w.phase = "won";
  } else if (w.ballsLeft <= 0) w.phase = "over";
  else w.phase = "aim";
}

/** Bounce a ball off a round thing; true when they touched. Shared with the aiming preview. */
function collide(ball: { x: number; y: number; vx: number; vy: number }, p: { x: number; y: number; r: number; kind: PegKind }, through: boolean): boolean {
  const dy = ball.y - p.y;
  const min = p.r + BALL_R;
  if (dy > min || dy < -min) return false;
  const dx = ball.x - p.x;
  const d = Math.hypot(dx, dy);
  if (d >= min) return false;
  if (through && p.kind !== "bumper") return true;
  const nx = d > 0.001 ? dx / d : 0;
  const ny = d > 0.001 ? dy / d : -1;
  ball.x = p.x + nx * min;
  ball.y = p.y + ny * min;
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    const e = p.kind === "bumper" ? 1.15 : 0.78;
    ball.vx -= (1 + e) * vn * nx;
    ball.vy -= (1 + e) * vn * ny;
    if (p.kind === "bumper") {
      // A bumper always sends the ball off with some life in it.
      const out = ball.vx * nx + ball.vy * ny;
      if (out < 240) {
        ball.vx += (240 - out) * nx;
        ball.vy += (240 - out) * ny;
      }
    }
  }
  return true;
}

function move(ball: { x: number; y: number; vx: number; vy: number }, gravity: number): void {
  ball.vy += gravity * DT;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > MAX_SPEED) {
    ball.vx *= MAX_SPEED / speed;
    ball.vy *= MAX_SPEED / speed;
  }
  ball.x += ball.vx * DT;
  ball.y += ball.vy * DT;
  if (ball.x < BALL_R) {
    ball.x = BALL_R;
    ball.vx = Math.abs(ball.vx) * 0.8;
  } else if (ball.x > WORLD_W - BALL_R) {
    ball.x = WORLD_W - BALL_R;
    ball.vx = -Math.abs(ball.vx) * 0.8;
  }
  if (ball.y < BALL_R) {
    ball.y = BALL_R;
    ball.vy = Math.abs(ball.vy) * 0.8;
  }
}

export function step(w: World): void {
  if (w.phase === "won" || w.phase === "over") return;
  w.time += DT;
  for (const p of w.pegs) if (p.motion) place(p, w.time);
  if (w.phase !== "fly") return;
  if (w.slowmo > 0) w.slowmo -= DT;
  const cx = catcherX(w.time);
  const half = catcherWidth(w) / 2;
  // Split balls join the list while it is being walked.
  for (let i = 0; i < w.balls.length; i += 1) {
    const ball = w.balls[i]!;
    ball.age += DT;
    if (ball.heavy > 0) ball.heavy -= DT;
    if (ball.magnet) {
      // Goal pegs pull gently when the ball passes close.
      for (const p of w.pegs) {
        if (p.kind !== "goal" || p.lit) continue;
        const dx = p.x - ball.x;
        const dy = p.y - ball.y;
        const d = Math.hypot(dx, dy);
        if (d > 95 || d < 1) continue;
        ball.vx += (dx / d) * 520 * DT;
        ball.vy += (dy / d) * 520 * DT;
      }
    }
    const prevY = ball.y;
    move(ball, GRAVITY * (ball.drift ? 0.45 : 1));
    const through = ball.heavy > 0;
    const pegs = w.pegs;
    for (let k = 0; k < pegs.length; k += 1) {
      const p = pegs[k]!;
      // Most pegs are nowhere near: rule them out before anything else.
      const dy = ball.y - p.y;
      if (dy > 22 || dy < -22 || !collide(ball, p, through)) continue;
      if (!through || p.kind === "bumper") w.events.push({ type: "bounce", x: p.x, y: p.y, speed: Math.hypot(ball.vx, ball.vy) });
      // A ball ploughing through a peg overlaps it for several steps: that is one touch.
      else if (p.lit) continue;
      touch(w, ball, p);
    }
    if (prevY <= CATCH_Y && ball.y > CATCH_Y && Math.abs(ball.x - cx) <= half) {
      // Caught: the ball comes back.
      w.ballsLeft += 1;
      bonus(w, "save", 200, ball.x, CATCH_Y - 14);
      w.events.push({ type: "catch", x: ball.x });
      ball.age = -1;
    } else if (ball.y > WORLD_H + BALL_R * 2 || ball.age > 40) {
      w.events.push({ type: "lost", x: ball.x });
      ball.age = -1;
    }
  }
  if (w.balls.some((b) => b.age < 0)) w.balls = w.balls.filter((b) => b.age >= 0);
  // Lit pegs a ball keeps landing on clear at once.
  if (w.worn) {
    w.worn = false;
    const groups = [...new Set(w.pegs.filter((p) => p.kind !== "bumper").map((p) => p.group))];
    pop(w, (p) => !(p.lit && p.hits >= HITS_TO_CLEAR));
    payGroups(w, groups);
  }
  if (w.balls.length === 0) endShot(w);
  if (w.events.length > 800) w.events.splice(0, w.events.length - 800);
}

export function drainEvents(w: World): Ev[] {
  const out = w.events;
  w.events = [];
  return out;
}

/**
 * Where a shot at this angle would go: points along the path up to the
 * first peg, or through a few bounces when `long` (the Guide power-up).
 * Touches nothing in the world.
 */
export function previewPath(w: World, angle: number, long = false): number[] {
  const a = clampAim(angle);
  const ball = { x: LAUNCH_X + Math.sin(a) * 16, y: LAUNCH_Y + Math.cos(a) * 16, vx: Math.sin(a) * LAUNCH_SPEED, vy: Math.cos(a) * LAUNCH_SPEED };
  const pts = [ball.x, ball.y];
  let bounces = long ? 4 : 0;
  const steps = Math.round((long ? 2.6 : 1.4) / DT);
  for (let i = 1; i <= steps; i += 1) {
    move(ball, GRAVITY);
    let hit = false;
    for (const p of w.pegs) if (collide(ball, p, false)) hit = true;
    if (i % 4 === 0 || hit) pts.push(ball.x, ball.y);
    if (hit) {
      if (bounces <= 0) break;
      bounces -= 1;
    }
    if (ball.y > CATCH_Y) break;
  }
  return pts;
}

/** Play one shot to its end on a copy of the world; returns the copy. Used by the generator and the tests. */
export function simulateShot(w: World, angle: number): World {
  const copy: World = { ...w, pegs: w.pegs.map((p) => ({ ...p })), balls: [], groupsDone: [...w.groupsDone], events: [] };
  if (!shoot(copy, angle)) return copy;
  for (let i = 0; i < 60 / DT && copy.phase === "fly"; i += 1) {
    step(copy);
    copy.events.length = 0;
  }
  return copy;
}

/** Turns real elapsed time into whole fixed steps, at a speed. */
export function createStepper(): (w: World, elapsedSeconds: number, speed?: number) => number {
  let acc = 0;
  return (w, elapsedSeconds, speed = 1) => {
    acc += Math.min(0.1, Math.max(0, elapsedSeconds)) * speed;
    let steps = 0;
    while (acc >= DT - 1e-9) {
      step(w);
      acc -= DT;
      steps += 1;
    }
    return steps;
  };
}
