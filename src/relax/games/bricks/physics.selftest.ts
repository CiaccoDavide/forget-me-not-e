/**
 * Run: npx --yes vite-node src/relax/games/bricks/physics.selftest.ts
 *
 * Inkbreak (#133): the ball never tunnels through bricks, walls or the
 * paddle at top speed, and moves at the same speed on 60 Hz and 120 Hz.
 */
import { LEVELS, endlessLevel } from "./levels";
import {
  BALL_R,
  BRICK_H,
  BRICK_W,
  COLS,
  DT,
  MAX_SPEED,
  PADDLE_Y,
  WORLD_H,
  WORLD_W,
  ballSpeed,
  bricksFromRows,
  createStepper,
  createWorld,
  launch,
  paddleWidth,
  step,
  type World,
} from "./physics";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const idle = { move: 0, target: null };
// Read through functions so earlier asserts do not narrow later checks.
const ph = (x: World): string => x.phase;
const count = (x: World): number => x.balls.length;

// --- level data is well formed
for (const [i, rows] of LEVELS.entries()) {
  for (const row of rows) assert(row.length === COLS && /^[.12#]+$/.test(row), `level ${i + 1}: bad row "${row}"`);
  assert(rows.some((r) => /[12]/.test(r)), `level ${i + 1} has breakable bricks`);
  const bricks = bricksFromRows(rows);
  for (const b of bricks) assert(b.x >= 0 && b.x + BRICK_W <= WORLD_W, "bricks inside the field");
}
assert(LEVELS.length >= 10, "ten hand-made levels");
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
for (let lvl = 11; lvl < 40; lvl += 1) {
  const rows = endlessLevel(lvl, rand);
  assert(rows.every((r) => r.length === COLS) && rows.some((r) => /[12]/.test(r)), "endless level playable");
}

// --- a step is small compared with every obstacle, so nothing can be skipped
assert(MAX_SPEED * DT < BALL_R, "ball moves less than its radius per step");
assert(MAX_SPEED * DT < BRICK_H / 2, "…and less than half a brick");

// --- serve / launch
let w = createWorld(1);
assert(w.phase === "serve" && w.lives === 3 && w.balls.length === 0, "starts on serve");
step(w, idle);
assert(w.phase === "serve", "nothing moves before launch");
launch(w);
assert(ph(w) === "play" && count(w) === 1 && w.balls[0]!.vy < 0, "launch goes up");
assert(Math.abs(Math.hypot(w.balls[0]!.vx, w.balls[0]!.vy) - ballSpeed(w)) < 1e-6, "launch speed");

// --- no tunnelling: fire balls at top speed from many spots and angles at a
// full wall of unbreakable bricks; none may ever appear above the wall.
function wallWorld(): World {
  const world = createWorld(3);
  world.level = 99; // top speed
  world.bricks = bricksFromRows(["##########", "##########"]);
  // Close the side gaps so the only way past is through a brick.
  world.phase = "play";
  return world;
}
const wallBottom = bricksFromRows(["#", "#"])[1]!.y + BRICK_H;
const wallTop = bricksFromRows(["#"])[0]!.y;
for (let i = 0; i < 400; i += 1) {
  const world = wallWorld();
  const angle = ((i % 40) / 40 - 0.5) * 2.4;
  const speed = ballSpeed(world);
  assert(Math.abs(speed - MAX_SPEED) < 1e-9, "level 99 runs at max speed");
  const x = 20 + ((i * 37) % (WORLD_W - 40));
  world.balls = [{ x, y: wallBottom + 30 + (i % 7) * 11, vx: speed * Math.sin(angle), vy: -speed * Math.cos(angle) }];
  world.paddleX = x;
  for (let s = 0; s < 1200 && world.phase === "play"; s += 1) {
    // Keep the paddle under the ball so the rally continues.
    step(world, { move: 0, target: world.balls[0]?.x ?? x });
    for (const b of world.balls) {
      const insideCols = b.x > 6 && b.x < WORLD_W - 6;
      assert(!(insideCols && b.y < wallTop - BALL_R), `ball ${i} tunnelled through the wall`);
      assert(b.x >= BALL_R - 1e-6 && b.x <= WORLD_W - BALL_R + 1e-6, "ball stays inside side walls");
      assert(b.y >= BALL_R - 1e-6 || b.vy > 0, "ball stays below the ceiling");
    }
  }
}

// --- paddle: a ball dropped straight onto it always comes back up
for (let i = 0; i < 60; i += 1) {
  const world = createWorld(5);
  world.level = 99;
  world.bricks = bricksFromRows(["1"]); // something left to break, far away
  world.phase = "play";
  const half = paddleWidth(world) / 2;
  const x = world.paddleX - half + (i / 59) * half * 2;
  world.balls = [{ x, y: PADDLE_Y - 40, vx: 0, vy: MAX_SPEED }];
  let bounced = false;
  for (let s = 0; s < 60; s += 1) {
    step(world, idle);
    if (world.balls[0] && world.balls[0].vy < 0) {
      bounced = true;
      break;
    }
  }
  assert(bounced, `paddle missed a ball above it (offset ${i})`);
}
// …and the hit position steers it: left edge goes left, right edge goes right.
const steer = (offset: number) => {
  const world = createWorld(5);
  world.bricks = bricksFromRows(["1"]);
  world.phase = "play";
  world.balls = [{ x: world.paddleX + offset, y: PADDLE_Y - 20, vx: 0, vy: 300 }];
  for (let s = 0; s < 40; s += 1) step(world, idle);
  return world.balls[0]!.vx;
};
assert(steer(-30) < 0 && steer(30) > 0 && Math.abs(steer(0)) < 1, "paddle angle follows hit position");

// --- bricks: normal dies in one hit, tough in two, solid never
const hits = (row: string, n: number) => {
  const world = createWorld(9);
  world.bricks = bricksFromRows([row, "1........."]); // second row keeps the level alive
  world.phase = "play";
  const target = world.bricks[0]!;
  for (let k = 0; k < n; k += 1) {
    world.balls = [{ x: target.x + BRICK_W / 2, y: target.y + BRICK_H + BALL_R + 2, vx: 0, vy: -300 }];
    for (let s = 0; s < 6; s += 1) step(world, idle);
  }
  return world.bricks[0]!;
};
assert(hits("....1.....", 1).hp === 0, "normal brick breaks in one hit");
assert(hits("....2.....", 1).hp === 1 && hits("....2.....", 2).hp === 0, "tough brick takes two");
assert(hits("....#.....", 5).hp === 1, "solid brick never breaks");

// --- clearing the last brick ends the level; launch starts the next
w = createWorld(11);
w.bricks = bricksFromRows(["....1.....", "....#....."]);
w.phase = "play";
const last = w.bricks[0]!;
w.balls = [{ x: last.x + BRICK_W / 2, y: last.y - BALL_R - 2, vx: 0, vy: 300 }];
for (let s = 0; s < 6; s += 1) step(w, idle);
assert(ph(w) === "cleared" && w.score === 110, "level cleared with bonus (solid bricks don't count)");
launch(w);
assert(w.level === 2 && ph(w) === "serve" && w.bricks.length > 0, "next level loads");

// --- losing the ball costs a life; the last one ends the game
w = createWorld(13);
launch(w);
w.balls = [{ x: 10, y: WORLD_H - 2, vx: 0, vy: 400 }];
w.paddleX = WORLD_W - 60;
for (let s = 0; s < 30; s += 1) step(w, idle);
assert(w.lives === 2 && ph(w) === "serve", "lose a life, serve again");
w.lives = 1;
launch(w);
w.balls = [{ x: 10, y: WORLD_H - 2, vx: 0, vy: 400 }];
w.paddleX = WORLD_W - 60;
for (let s = 0; s < 30; s += 1) step(w, idle);
assert(w.lives === 0 && ph(w) === "over", "game over on the last life");

// --- same speed at 60 Hz and 120 Hz (and with jittery frames)
const run = (frames: number[]) => {
  const world = createWorld(21);
  launch(world);
  const advance = createStepper();
  let steps = 0;
  for (const f of frames) steps += advance(world, f, idle);
  return { steps, ball: world.balls[0] ?? null, score: world.score };
};
const at60 = run(Array(120).fill(1 / 60));
const at120 = run(Array(240).fill(1 / 120));
const jitter = run(Array.from({ length: 160 }, (_, i) => (i % 2 ? 0.009 : 0.016)));
assert(at60.steps === 240 && at120.steps === 240, `two seconds = 240 steps (got ${at60.steps}/${at120.steps})`);
assert(JSON.stringify(at60) === JSON.stringify(at120), "identical state after two seconds at 60 and 120 Hz");
assert(Math.abs(jitter.steps - 240) <= 1, "jittery frames run the same amount of simulation");
// A long stall is clamped instead of replayed.
const stall = createStepper();
const sw = createWorld(1);
assert(stall(sw, 5, idle) <= 12, "a 5 s gap advances at most 0.1 s");

console.log("bricks physics selftest ok");
