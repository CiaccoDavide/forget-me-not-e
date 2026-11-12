/**
 * Pebblefall (#178): pure fixed-timestep peg-board rules. Same seed and
 * shots always produce the same score and clears.
 */
import {
  BALL_R,
  PEG_R,
  POWER_KINDS,
  WORLD_H,
  WORLD_W,
  generate,
  type Board,
  type PegSpec,
  type PowerKind,
} from "./generate";

export { WORLD_W, WORLD_H, BALL_R, PEG_R, POWER_KINDS };
export type { PowerKind, Board, PegSpec };

export const DT = 1 / 120;
export const GRAVITY = 820;
export const LAUNCH_SPEED = 320;
export const MAX_SPEED = 560;
export const CATCHER_Y = 608;
export const CATCHER_H = 14;
export const LAUNCH_Y = 36;
export const BLOOM_R = 56;

export type Phase = "aim" | "play" | "cleared" | "over";

export type Peg = PegSpec & {
  id: number;
  lit: boolean;
  cleared: boolean;
};

export type Ball = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Pegs already bounced this flight (prevents multi-hit spam). */
  touched: Set<number>;
  chain: number;
  heavy: number;
  magnet: number;
  drift: number;
};

export type Catcher = { x: number; w: number; vx: number };

export type GameEvent =
  | { type: "pegHit"; x: number; y: number; goal: boolean; chain: number }
  | { type: "pegClear"; x: number; y: number; goal: boolean }
  | { type: "power"; kind: PowerKind; x: number; y: number }
  | { type: "bonus"; name: string; points: number }
  | { type: "catch"; x: number }
  | { type: "boardClear" }
  | { type: "ballLost" };

export type World = {
  board: Board;
  pegs: Peg[];
  balls: Ball[];
  catcher: Catcher;
  phase: Phase;
  aim: number;
  ballsLeft: number;
  score: number;
  boardIndex: number;
  /** Shots fired this board (for progress). */
  shots: number;
  guide: number;
  wideLeft: number;
  statusBonus: string;
  events: GameEvent[];
  time: number;
  slowmo: number;
};

const MAX_EVENTS = 200;

function pushEvent(w: World, e: GameEvent): void {
  if (w.events.length >= MAX_EVENTS) w.events.shift();
  w.events.push(e);
}

export function drainEvents(w: World): GameEvent[] {
  const out = w.events;
  w.events = [];
  return out;
}

function clampSpeed(b: Ball): void {
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > MAX_SPEED) {
    const s = MAX_SPEED / sp;
    b.vx *= s;
    b.vy *= s;
  }
}

function makePegs(specs: readonly PegSpec[]): Peg[] {
  return specs.map((p, id) => ({ ...p, id, lit: false, cleared: false }));
}

export function createWorld(seed: number, difficulty: number, boardIndex = 1): World {
  const board = generate(seed, difficulty);
  return {
    board,
    pegs: makePegs(board.pegs),
    balls: [],
    catcher: { x: WORLD_W / 2, w: 72, vx: 55 },
    phase: "aim",
    aim: 0,
    ballsLeft: board.balls,
    score: 0,
    boardIndex,
    shots: 0,
    guide: 0,
    wideLeft: 0,
    statusBonus: "",
    events: [],
    time: 0,
    slowmo: 0,
  };
}

/** Restore a saved run (seed/board/score/balls). */
export function worldFromProgress(p: {
  seed: number;
  difficulty: number;
  boardIndex: number;
  score: number;
  ballsLeft: number;
}): World {
  const w = createWorld(p.seed, p.difficulty, p.boardIndex);
  w.score = p.score;
  w.ballsLeft = p.ballsLeft;
  return w;
}

export function setAim(w: World, aim: number): void {
  w.aim = Math.max(-1.05, Math.min(1.05, aim));
}

export function aimFromPointer(w: World, x: number, y: number): void {
  const dx = x - WORLD_W / 2;
  const dy = Math.max(20, y - LAUNCH_Y);
  setAim(w, Math.atan2(dx, dy));
}

/** Preview polyline of the first stretch (and optional first bounce when Guide). */
export function aimPreview(w: World, steps = 48): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  let x = WORLD_W / 2;
  let y = LAUNCH_Y;
  let vx = Math.sin(w.aim) * LAUNCH_SPEED;
  let vy = Math.cos(w.aim) * LAUNCH_SPEED;
  const n = w.guide > 0 ? steps * 2 : steps;
  let bounced = false;
  for (let i = 0; i < n; i += 1) {
    vy += GRAVITY * DT;
    x += vx * DT;
    y += vy * DT;
    if (x < BALL_R || x > WORLD_W - BALL_R) {
      vx *= -1;
      x = Math.max(BALL_R, Math.min(WORLD_W - BALL_R, x));
    }
    pts.push({ x, y });
    if (y > WORLD_H - 40) break;
    if (w.guide > 0 && !bounced) {
      for (const peg of w.pegs) {
        if (peg.cleared) continue;
        const dx = x - peg.x;
        const dy = y - peg.y;
        const min = PEG_R + BALL_R;
        if (dx * dx + dy * dy < min * min) {
          const dist = Math.hypot(dx, dy) || 1;
          const nx = dx / dist;
          const ny = dy / dist;
          const vn = vx * nx + vy * ny;
          if (vn < 0) {
            vx -= 2 * vn * nx;
            vy -= 2 * vn * ny;
          }
          bounced = true;
          break;
        }
      }
    }
  }
  return pts;
}

function spawnBall(aim: number, heavy = 0, magnet = 0, drift = 0): Ball {
  return {
    x: WORLD_W / 2,
    y: LAUNCH_Y,
    vx: Math.sin(aim) * LAUNCH_SPEED,
    vy: Math.cos(aim) * LAUNCH_SPEED,
    touched: new Set(),
    chain: 0,
    heavy,
    magnet,
    drift,
  };
}

export function launch(w: World): boolean {
  if (w.phase !== "aim" || w.ballsLeft <= 0) return false;
  w.ballsLeft -= 1;
  w.shots += 1;
  if (w.guide > 0) w.guide -= 1;
  w.balls = [spawnBall(w.aim)];
  w.phase = "play";
  w.statusBonus = "";
  return true;
}

/** Apply a recorded shot aim (for determinism tests). */
export function launchAt(w: World, aim: number): boolean {
  setAim(w, aim);
  return launch(w);
}

function lightPeg(w: World, ball: Ball, peg: Peg): void {
  if (peg.cleared || peg.lit) return;
  peg.lit = true;
  ball.chain += 1;
  const pts = 10 + ball.chain * 4 + (peg.goal ? 25 : 0);
  w.score += pts;
  pushEvent(w, { type: "pegHit", x: peg.x, y: peg.y, goal: peg.goal, chain: ball.chain });
  if (ball.chain >= 6) {
    const bonus = 40;
    w.score += bonus;
    w.statusBonus = "long chain";
    pushEvent(w, { type: "bonus", name: "long chain", points: bonus });
  }
  if (peg.power) {
    applyPower(w, ball, peg, peg.power);
    peg.power = null;
  }
  if (ball.heavy > 0) {
    // Heavy ploughs: light nearby pegs without needing a bounce.
    for (const other of w.pegs) {
      if (other.cleared || other.lit || other.id === peg.id) continue;
      const dx = other.x - peg.x;
      const dy = other.y - peg.y;
      if (dx * dx + dy * dy < BLOOM_R * BLOOM_R * 0.35) lightPeg(w, ball, other);
    }
  }
}

function applyPower(w: World, ball: Ball, peg: Peg, kind: PowerKind): void {
  pushEvent(w, { type: "power", kind, x: peg.x, y: peg.y });
  w.statusBonus = kind;
  switch (kind) {
    case "split": {
      if (w.balls.length < 4) {
        const twin = spawnBall(w.aim + 0.25, ball.heavy, ball.magnet, ball.drift);
        twin.x = ball.x;
        twin.y = ball.y;
        twin.vx = -ball.vx * 0.7;
        twin.vy = ball.vy * 0.85;
        twin.chain = ball.chain;
        w.balls.push(twin);
      }
      break;
    }
    case "bloom": {
      for (const other of w.pegs) {
        if (other.cleared || other.lit) continue;
        const dx = other.x - peg.x;
        const dy = other.y - peg.y;
        if (dx * dx + dy * dy <= BLOOM_R * BLOOM_R) lightPeg(w, ball, other);
      }
      break;
    }
    case "guide":
      w.guide = Math.max(w.guide, 2);
      break;
    case "heavy":
      ball.heavy = Math.max(ball.heavy, 1.2);
      break;
    case "wide":
      w.wideLeft = Math.max(w.wideLeft, 3);
      w.catcher.w = 110;
      break;
    case "magnet":
      ball.magnet = Math.max(ball.magnet, 2.5);
      break;
    case "extra":
      w.ballsLeft += 1;
      break;
    case "drift":
      ball.drift = Math.max(ball.drift, 2.2);
      break;
  }
}

function bouncePeg(ball: Ball, peg: Peg): void {
  const dx = ball.x - peg.x;
  const dy = ball.y - peg.y;
  const dist = Math.hypot(dx, dy) || 1;
  const min = PEG_R + BALL_R;
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = min - dist;
  if (overlap > 0) {
    ball.x += nx * (overlap + 0.4);
    ball.y += ny * (overlap + 0.4);
  }
  if (ball.heavy > 0) {
    // Soft deflection while ploughing.
    ball.vx += nx * 40;
    ball.vy += ny * 40;
    return;
  }
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    ball.vx -= 1.85 * vn * nx;
    ball.vy -= 1.85 * vn * ny;
  }
  // Tiny positional noise avoided — keep deterministic.
  clampSpeed(ball);
}

function clearLit(w: World): void {
  const byGroup = new Map<number, Peg[]>();
  for (const peg of w.pegs) {
    if (!peg.lit || peg.cleared) continue;
    peg.cleared = true;
    peg.lit = false;
    pushEvent(w, { type: "pegClear", x: peg.x, y: peg.y, goal: peg.goal });
    const list = byGroup.get(peg.group) ?? [];
    list.push(peg);
    byGroup.set(peg.group, list);
  }
  for (const [, group] of byGroup) {
    const allGone = w.pegs
      .filter((p) => p.group === group[0]!.group)
      .every((p) => p.cleared);
    if (allGone && group.length >= 4) {
      const bonus = 80;
      w.score += bonus;
      w.statusBonus = "pattern clear";
      pushEvent(w, { type: "bonus", name: "pattern clear", points: bonus });
    }
  }
}

function goalsRemain(w: World): boolean {
  return w.pegs.some((p) => p.goal && !p.cleared);
}

function finishBoard(w: World): void {
  const unused = w.ballsLeft;
  if (unused > 0) {
    const bonus = unused * 50;
    w.score += bonus;
    pushEvent(w, { type: "bonus", name: "unused balls", points: bonus });
  }
  w.phase = "cleared";
  w.balls = [];
  w.slowmo = 0.9;
  pushEvent(w, { type: "boardClear" });
}

function stepCatcher(w: World, dt: number): void {
  const half = w.catcher.w / 2;
  w.catcher.x += w.catcher.vx * dt;
  if (w.catcher.x < half + 8) {
    w.catcher.x = half + 8;
    w.catcher.vx = Math.abs(w.catcher.vx);
  }
  if (w.catcher.x > WORLD_W - half - 8) {
    w.catcher.x = WORLD_W - half - 8;
    w.catcher.vx = -Math.abs(w.catcher.vx);
  }
}

function stepBall(w: World, ball: Ball, dt: number): void {
  const g = ball.drift > 0 ? GRAVITY * 0.35 : GRAVITY;
  ball.vy += g * dt;
  if (ball.magnet > 0) {
    let best: Peg | null = null;
    let bestD = 90;
    for (const peg of w.pegs) {
      if (!peg.goal || peg.cleared) continue;
      const d = Math.hypot(peg.x - ball.x, peg.y - ball.y);
      if (d < bestD) {
        bestD = d;
        best = peg;
      }
    }
    if (best) {
      const dx = best.x - ball.x;
      const dy = best.y - ball.y;
      const len = Math.hypot(dx, dy) || 1;
      ball.vx += (dx / len) * 180 * dt;
      ball.vy += (dy / len) * 180 * dt;
    }
  }
  // Sub-steps to avoid tunnelling through pegs at high speed.
  const parts = 3;
  const sdt = dt / parts;
  for (let s = 0; s < parts; s += 1) {
    ball.x += ball.vx * sdt;
    ball.y += ball.vy * sdt;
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
    for (const peg of w.pegs) {
      if (peg.cleared) continue;
      const dx = ball.x - peg.x;
      const dy = ball.y - peg.y;
      const min = PEG_R + BALL_R;
      if (dx * dx + dy * dy < min * min) {
        bouncePeg(ball, peg);
        if (!ball.touched.has(peg.id)) {
          ball.touched.add(peg.id);
          lightPeg(w, ball, peg);
        }
      }
    }
  }
  if (ball.heavy > 0) ball.heavy = Math.max(0, ball.heavy - dt);
  if (ball.magnet > 0) ball.magnet = Math.max(0, ball.magnet - dt);
  if (ball.drift > 0) ball.drift = Math.max(0, ball.drift - dt);
  clampSpeed(ball);
}

function tryCatch(w: World, ball: Ball): "catch" | "lost" | null {
  if (ball.y < CATCHER_Y - BALL_R) return null;
  if (ball.y > WORLD_H + BALL_R * 2) return "lost";
  const half = w.catcher.w / 2;
  if (Math.abs(ball.x - w.catcher.x) <= half && ball.y >= CATCHER_Y - BALL_R - 4) {
    return "catch";
  }
  if (ball.y > CATCHER_Y + CATCHER_H) return "lost";
  return null;
}

export function step(w: World, dt: number): void {
  if (w.phase === "cleared" || w.phase === "over") {
    if (w.slowmo > 0) w.slowmo = Math.max(0, w.slowmo - dt);
    return;
  }
  w.time += dt;
  stepCatcher(w, dt);
  if (w.phase !== "play") return;

  const alive: Ball[] = [];
  for (const ball of w.balls) {
    stepBall(w, ball, dt);
    const fate = tryCatch(w, ball);
    if (fate === "catch") {
      w.score += 30;
      w.statusBonus = "catcher save";
      pushEvent(w, { type: "catch", x: ball.x });
      pushEvent(w, { type: "bonus", name: "catcher save", points: 30 });
      // Return as an extra ball for the board.
      w.ballsLeft += 1;
    } else if (fate === "lost") {
      pushEvent(w, { type: "ballLost" });
    } else {
      alive.push(ball);
    }
  }
  w.balls = alive;

  if (w.balls.length === 0) {
    const hadGoals = goalsRemain(w);
    clearLit(w);
    if (!goalsRemain(w)) {
      if (hadGoals) {
        const lastBonus = 120;
        w.score += lastBonus;
        w.statusBonus = "last goal";
        pushEvent(w, { type: "bonus", name: "last goal", points: lastBonus });
      }
      finishBoard(w);
      return;
    }
    if (w.wideLeft > 0) {
      w.wideLeft -= 1;
      if (w.wideLeft <= 0) w.catcher.w = 72;
    }
    w.phase = w.ballsLeft <= 0 ? "over" : "aim";
  } else if (!goalsRemain(w)) {
    // Last goal lit/cleared while balls still fly — celebrate now.
    clearLit(w);
    finishBoard(w);
  }
}

/** Advance one fixed DT (optionally several for fast-forward). */
export function tick(w: World, steps = 1): void {
  for (let i = 0; i < steps; i += 1) step(w, DT);
}

export function nextBoard(w: World, seed: number): World {
  const next = createWorld(seed, w.board.difficulty + 1, w.boardIndex + 1);
  next.score = w.score;
  return next;
}

export function goalsLeft(w: World): number {
  return w.pegs.filter((p) => p.goal && !p.cleared).length;
}

export function litCount(w: World): number {
  return w.pegs.filter((p) => p.lit && !p.cleared).length;
}
