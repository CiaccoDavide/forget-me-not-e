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
  FAST_CAP,
  MAX_SPEED,
  NEGATIVE_POWERS,
  PADDLE_W,
  PADDLE_W_SHRUNK,
  POWER_DURATION,
  SHIELD_Y,
  PADDLE_Y,
  WORLD_H,
  WORLD_W,
  ballSpeed,
  bricksFromRows,
  comboMultiplier,
  createStepper,
  drainEvents,
  dropTable,
  createWorld,
  launch,
  paddleWidth,
  step,
  type PowerKind,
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
  for (const row of rows) assert(row.length === COLS && /^[.12#*+~]+$/.test(row), `level ${i + 1}: bad row "${row}"`);
  assert(rows.some((r) => /[12*+~]/.test(r)), `level ${i + 1} has breakable bricks`);
  const bricks = bricksFromRows(rows);
  for (const b of bricks) assert(b.x >= 0 && b.x + BRICK_W <= WORLD_W, "bricks inside the field");
}
assert(LEVELS.length >= 10, "ten hand-made levels");
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
for (let lvl = 11; lvl < 40; lvl += 1) {
  const rows = endlessLevel(lvl, rand);
  assert(rows.every((r) => r.length === COLS) && rows.some((r) => /[12*+~]/.test(r)), "endless level playable");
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

// ===== #151: power-ups, brick kinds, combo, events =====

/** A playing world with the given rows, no ball, paddle in the middle. */
function arena(rows: string[], seedN = 31): World {
  const world = createWorld(seedN);
  world.bricks = bricksFromRows(rows);
  world.phase = "play";
  world.events = [];
  return world;
}
/** Drop a power-up straight onto the paddle and run until it is caught. */
function give(world: World, kind: PowerKind): void {
  // Park a ball so the round does not end while the token falls.
  if (world.balls.length === 0) world.balls = [{ x: 30, y: 300, vx: 0, vy: 0, stuck: null }];
  world.powerUps.push({ x: world.paddleX, y: PADDLE_Y - 2, kind });
  step(world, idle);
  assert(world.powerUps.length === 0, `${kind} was caught`);
}
/** Send one ball straight up into the brick from just below it. */
function shoot(world: World, index: number, steps = 6): void {
  const target = world.bricks[index]!;
  world.balls = [{ x: target.x + BRICK_W / 2, y: target.y + BRICK_H + BALL_R + 2, vx: 0, vy: -300 }];
  for (let s = 0; s < steps; s += 1) step(world, idle);
}
const bombs = (x: World): number => x.bombs;
const combo = (x: World): number => x.combo;

// --- the fast ball stays inside the no-tunnelling budget
assert(MAX_SPEED * FAST_CAP * DT < BALL_R, "fast ball still moves less than its radius per step");
w = arena(["1"]);
w.level = 99;
give(w, "fast");
assert(ballSpeed(w) <= MAX_SPEED * FAST_CAP + 1e-9, "fast is capped");
give(w, "slow");
assert(w.timers.fast === 0 && w.timers.slow > 0, "slow cancels fast");

// --- timed power-ups: start at their duration, refresh, and run out
w = arena(["1"]);
give(w, "wide");
assert(paddleWidth(w) > PADDLE_W && Math.abs(w.timers.wide - POWER_DURATION.wide) < 0.02, "wide paddle starts its timer");
for (let s = 0; s < 240; s += 1) step(w, idle);
give(w, "wide");
assert(w.timers.wide > POWER_DURATION.wide - 0.02, "catching it again refreshes the timer");
give(w, "shrink");
assert(paddleWidth(w) === PADDLE_W_SHRUNK && w.timers.wide === 0, "shrink replaces wide");
for (let s = 0; s < POWER_DURATION.shrink / DT + 2; s += 1) step(w, idle);
assert(paddleWidth(w) === PADDLE_W, "shrink runs out");

// --- reverse: keys and pointer steer the other way
w = arena(["1"]);
give(w, "reverse");
let before = w.paddleX;
step(w, { move: 1, target: null });
assert(w.paddleX < before, "reversed keys move left on →");
before = w.paddleX;
step(w, { move: 0, target: WORLD_W - 10 });
assert(w.paddleX < before, "reversed pointer mirrors the target");

// --- heavy ball: breaks a two-hit brick at once
w = arena(["....2.....", "1........."]);
give(w, "heavy");
shoot(w, 0);
assert(w.bricks[0]!.hp === 0, "heavy ball does two damage");

// --- fireball: passes through breakable bricks, still bounces off solid ones
w = arena(["....1.....", "....1.....", "....1.....", "1........."]);
give(w, "fire");
shoot(w, 2, 40);
assert(w.bricks[0]!.hp === 0 && w.bricks[1]!.hp === 0 && w.bricks[2]!.hp === 0, "fireball burns a column");
w = arena(["....#.....", "1........."]);
give(w, "fire");
shoot(w, 0, 10);
assert(w.balls[0]!.vy > 0, "fireball bounces off unbreakable bricks");

// --- bomb: the next brick hit explodes and damages its neighbours, once
w = arena(["...111....", "...111....", "...111....", "1........."]);
give(w, "bomb");
assert(w.bombs === 1, "bomb charge stored");
shoot(w, 7); // bottom middle
assert(bombs(w) === 0 && w.bricks[7]!.hp === 0, "bomb used on the brick it hit");
assert([3, 4, 5, 6, 8].every((i) => w.bricks[i]!.hp === 0), "neighbours destroyed");
assert([0, 1, 2].every((i) => w.bricks[i]!.hp === 1), "bricks two rows away untouched");
assert(drainEvents(w).some((e) => e.type === "explosion"), "explosion event emitted");

// --- explosive bricks chain into each other
w = arena(["1**11.....", ".........1"]);
shoot(w, 1);
assert([0, 1, 2].every((i) => w.bricks[i]!.hp === 0), "explosive breaks both neighbours");
assert(w.bricks[3]!.hp === 0 && w.bricks[4]!.hp === 1, "…and sets off the next explosive, which reaches one further");

// --- carrier bricks always drop a helpful power-up
for (let sd = 1; sd <= 40; sd += 1) {
  w = arena(["....+.....", "1........."], sd);
  w.level = 30; // hindrances are common here, carriers still never drop one
  shoot(w, 0, 3);
  assert(w.powerUps.length === 1, "carrier drops a power-up");
  assert(!NEGATIVE_POWERS.includes(w.powerUps[0]!.kind), "carrier drop is helpful");
}

// --- drop table: useless power-ups are not rolled; hindrances grow with level
w = arena(["1"]);
w.lives = 5;
w.shield = true;
w.bombs = 3;
let kinds = dropTable(w).map((e) => e.kind);
assert(!kinds.includes("life") && !kinds.includes("shield") && !kinds.includes("bomb"), "no useless drops");
assert(NEGATIVE_POWERS.every((k) => kinds.includes(k)), "hindrances are in the table");
const share = (lvl: number) => {
  const x = arena(["1"]);
  x.level = lvl;
  const table = dropTable(x);
  const total = table.reduce((n, e) => n + e.weight, 0);
  return table.filter((e) => NEGATIVE_POWERS.includes(e.kind)).reduce((n, e) => n + e.weight, 0) / total;
};
assert(share(1) < share(8) && share(8) <= share(40) && share(40) < 0.25, "hindrance share scales gently");
kinds = dropTable(w, true).map((e) => e.kind);
assert(kinds.length >= 8 && !kinds.some((k) => NEGATIVE_POWERS.includes(k)), "helpful-only table");

// --- shield: saves one ball, then is gone
w = arena(["1"]);
give(w, "shield");
w.paddleX = WORLD_W - 60;
w.balls = [{ x: 20, y: SHIELD_Y - 20, vx: 0, vy: 300 }];
for (let s = 0; s < 40; s += 1) step(w, idle);
assert(!w.shield && count(w) === 1 && w.balls[0]!.vy < 0, "shield bounced the ball once");
w.balls = [{ x: 20, y: SHIELD_Y - 20, vx: 0, vy: 300 }];
for (let s = 0; s < 60; s += 1) step(w, idle);
assert(w.lives === 2, "second fall costs a life");

// --- sticky: the ball is held, follows the paddle, and launch releases it
w = arena(["1"]);
give(w, "sticky");
w.balls = [{ x: w.paddleX + 20, y: PADDLE_Y - 20, vx: 0, vy: 300 }];
for (let s = 0; s < 20; s += 1) step(w, idle);
assert(w.balls[0]!.stuck != null, "ball sticks to the paddle");
for (let s = 0; s < 30; s += 1) step(w, { move: -1, target: null });
assert(Math.abs(w.balls[0]!.x - (w.paddleX + w.balls[0]!.stuck!)) < 1e-6, "held ball follows the paddle");
launch(w);
assert(w.balls[0]!.stuck == null && w.balls[0]!.vy < 0 && w.balls[0]!.vx > 0, "release aims by hold position");
// …and it lets go by itself when the timer ends.
w = arena(["1"]);
give(w, "sticky");
w.balls = [{ x: w.paddleX, y: PADDLE_Y - 20, vx: 0, vy: 300 }];
for (let s = 0; s < POWER_DURATION.sticky / DT + 5; s += 1) step(w, idle);
assert(w.balls.every((b) => b.stuck == null), "sticky timer releases the ball");

// --- laser: shots from the paddle break the brick above it
w = arena(["1.........", "....1....."]);
w.paddleX = w.bricks[1]!.x + BRICK_W / 2 + 30; // a shot lines up with the brick
give(w, "laser");
for (let s = 0; s < 240 && w.bricks[1]!.hp > 0; s += 1) step(w, idle);
assert(w.bricks[1]!.hp === 0, "laser broke the brick above the paddle");
assert(w.shots.every((sh) => sh.y >= 0), "shots leave the field");

// --- magnet: falling tokens drift towards the paddle
w = arena(["1"]);
give(w, "magnet");
w.powerUps.push({ x: 40, y: 100, kind: "wide" });
for (let s = 0; s < 120; s += 1) step(w, idle);
assert(w.powerUps[0]!.x > 40 + 100, "magnet pulls tokens sideways");

// --- moving bricks stay in the field, never overlap, and take two hits
w = arena(["~...~....~", "1........."]);
for (let s = 0; s < 4000; s += 1) {
  step(w, idle);
  if (s === 0) w.balls = [{ x: 30, y: 400, vx: 0, vy: 0, stuck: 0 }]; // parked, keeps the round alive
  const row = w.bricks.filter((b) => b.kind === "moving").sort((a, b) => a.x - b.x);
  for (const [i, b] of row.entries()) {
    assert(b.x >= 0 && b.x + BRICK_W <= WORLD_W, "moving brick inside the field");
    if (i > 0) assert(b.x >= row[i - 1]!.x + BRICK_W, "moving bricks never overlap");
  }
}
assert(w.bricks[0]!.x !== bricksFromRows(["~"])[0]!.x, "moving bricks moved");
assert(bricksFromRows(["~"])[0]!.hp === 2, "moving bricks take two hits");

// --- combo: bricks broken without touching the paddle raise the multiplier
assert(comboMultiplier(0) === 1 && comboMultiplier(3) === 1 && comboMultiplier(4) === 2, "×2 from the 4th brick");
assert(comboMultiplier(8) === 3 && comboMultiplier(500) === 5, "multiplier is capped");
w = arena(["11111.....", ".........1"]);
w.score = 0;
for (let i = 0; i < 5; i += 1) shoot(w, i, 3);
assert(w.combo === 5 && w.score === 10 * 3 + 20 * 2, `4th and 5th bricks score double (got ${w.score})`);
w.balls = [{ x: w.paddleX, y: PADDLE_Y - 20, vx: 0, vy: 300 }];
for (let s = 0; s < 20; s += 1) step(w, idle);
assert(combo(w) === 0, "touching the paddle resets the combo");
// Fast ball doubles the score on top.
w = arena(["1.........", ".........1"]);
w.score = 0;
give(w, "fast");
shoot(w, 0, 3);
assert(w.score === 20, "fast ball scores double");

// --- events: emitted for the renderer, drained once, bounded
w = arena(["....2.....", "1........."]);
shoot(w, 0);
let ev = drainEvents(w);
assert(ev.some((e) => e.type === "brickHit" && e.kind === "tough"), "brickHit event");
shoot(w, 0);
ev = drainEvents(w);
assert(ev.some((e) => e.type === "brickBroken" && e.kind === "tough" && e.combo === 1), "brickBroken event");
assert(drainEvents(w).length === 0, "events drain once");
w = arena(["1"]);
w.balls = [{ x: 100, y: 300, vx: 300, vy: -100 }];
for (let s = 0; s < 20000 && w.phase === "play"; s += 1) step(w, { move: 0, target: w.balls[0]?.x ?? 0 });
assert(w.events.length <= 240, "undrained events stay bounded");

// --- losing a life or clearing a level drops every active effect
w = arena(["1"]);
for (const k of ["wide", "laser", "bomb", "shield", "fog"] as const) give(w, k);
w.shield = false;
w.balls = [{ x: 10, y: WORLD_H - 2, vx: 0, vy: 400 }];
w.paddleX = WORLD_W - 80;
for (let s = 0; s < 30; s += 1) step(w, idle);
assert(ph(w) === "serve" && w.bombs === 0 && Object.values(w.timers).every((v) => v === 0), "effects reset with the life");
assert(drainEvents(w).some((e) => e.type === "lifeLost"), "lifeLost event");

// --- determinism: same seed and inputs give the same world, events or not
const replay = (drain: boolean) => {
  const world = createWorld(77);
  world.level = 6;
  launch(world);
  for (let s = 0; s < 6000 && world.phase !== "over"; s += 1) {
    if (world.phase !== "play") launch(world);
    step(world, { move: 0, target: (world.balls[0]?.x ?? 240) + ((s >> 6) % 3) * 9 - 9 });
    if (drain) drainEvents(world);
  }
  world.events = [];
  return JSON.stringify(world);
};
assert(replay(true) === replay(false), "draining events never changes the simulation");
assert(replay(true) === replay(true), "same seed and inputs → same world");

console.log("bricks physics selftest ok");
