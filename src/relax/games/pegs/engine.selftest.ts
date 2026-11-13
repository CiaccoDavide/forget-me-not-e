/**
 * Run: npx --yes vite-node src/relax/games/pegs/engine.selftest.ts
 * Inkfall (#178): physics, clearing, chain scoring, bonuses, every
 * power-up, saving and determinism.
 */
import {
  BALL_R,
  CATCH_Y,
  DT,
  LAUNCH_X,
  MAX_AIM,
  MAX_SPEED,
  PEG_R,
  POWER_IDS,
  WORLD_H,
  WORLD_W,
  catcherWidth,
  catcherX,
  chainMult,
  clampAim,
  createStepper,
  createWorld,
  drainEvents,
  previewPath,
  shoot,
  simulateShot,
  step,
  type Ball,
  type Board,
  type Ev,
  type PegKind,
  type PegSpec,
  type PowerId,
  type World,
} from "./engine";
import { runBoard } from "./generate";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

let nextId = 0;
const peg = (x: number, y: number, kind: PegKind = "peg", power: PowerId | null = null, group = 0): PegSpec => ({ id: nextId++, x, y, kind, power, group, motion: null });
const board = (pegs: PegSpec[], balls = 3): Board => ({ seed: 1, difficulty: 1, pegs, balls });
/** A far goal peg, so a board is not finished by accident. */
const farGoal = (): PegSpec => peg(20, 590, "goal", null, 99);
/** Put a ball straight into the world, falling. */
function dropAt(w: World, x: number, y: number, vx = 0, vy = 200): Ball {
  assert(shoot(w, 0), "a ball is available");
  const b = w.balls[0]!;
  Object.assign(b, { x, y, vx, vy });
  return b;
}
function fly(w: World, seconds = 30): Ev[] {
  const out: Ev[] = [];
  for (let i = 0; i < seconds / DT && w.phase === "fly"; i += 1) {
    step(w);
    out.push(...drainEvents(w));
  }
  return out;
}
const phase = (w: World): string => w.phase;
const bonuses = (evs: Ev[]): string[] => evs.flatMap((e) => (e.type === "bonus" ? [e.id] : []));

// ---- a ball never passes through a peg or a wall, even at top speed
{
  assert(MAX_SPEED * DT < PEG_R, "one step at top speed is shorter than a peg's radius");
  for (let off = -12; off <= 12; off += 1.5) {
    const w = createWorld(board([peg(240, 300), farGoal()]));
    const b = dropAt(w, 240 + off, 200, 0, MAX_SPEED);
    let closest = Infinity;
    for (let i = 0; i < 40; i += 1) {
      step(w);
      if (w.balls.length === 0) break;
      closest = Math.min(closest, Math.hypot(b.x - 240, b.y - 300));
    }
    assert(closest >= PEG_R + BALL_R - 0.001, `offset ${off}: the ball got ${closest.toFixed(2)} from the peg's centre`);
    assert(b.y < 300 || Math.abs(b.x - 240) > 4, `offset ${off}: the ball went through the peg`);
  }
  const w = createWorld(board([farGoal()]));
  const b = dropAt(w, 30, 300, -MAX_SPEED, 0);
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < 200 && w.balls.length > 0; i += 1) {
    step(w);
    minX = Math.min(minX, b.x);
    maxX = Math.max(maxX, b.x);
  }
  assert(minX >= BALL_R && maxX <= WORLD_W - BALL_R, "walls hold the ball");
}

// ---- lit pegs stay until the ball has left, then clear
{
  const target = peg(240, 300);
  const w = createWorld(board([target, peg(100, 100), farGoal()]));
  dropAt(w, 243, 250);
  for (let i = 0; i < 60; i += 1) step(w);
  const hit = w.pegs.find((p) => p.id === target.id)!;
  assert(hit.lit && phase(w) === "fly", "the peg is lit and still there while the ball flies");
  const evs = fly(w);
  assert(!w.pegs.some((p) => p.id === target.id) && w.pegs.length === 2, "it clears when the shot ends; untouched pegs stay");
  assert(evs.some((e) => e.type === "pop") && evs.some((e) => e.type === "shotEnd"), "clearing is announced");
  assert(phase(w) === "aim" && w.ballsLeft >= 2, "the next ball is ready");
}

// ---- a ball cannot come to rest on a peg
{
  const w = createWorld(board([peg(240, 300), farGoal()]));
  dropAt(w, 240, 280, 0, 0);
  const evs = fly(w, 39);
  assert(phase(w) === "aim", "a ball dropped dead centre still leaves the board");
  assert(evs.filter((e) => e.type === "bounce").length <= 8, "the peg gives way after a few hits");
}

// ---- chain scoring: each peg lit by the same shot is worth more
{
  assert(chainMult(1) === 1 && chainMult(4) === 1 && chainMult(5) === 2 && chainMult(10) === 3, "the multiplier steps up every five pegs");
  const column = Array.from({ length: 6 }, (_, i) => peg(240, 150 + i * 45));
  const w = createWorld(board([...column, farGoal()]));
  // A heavy ball goes straight down the column, lighting each peg in turn.
  dropAt(w, 240, 120, 0, 60).heavy = 20;
  const flown = fly(w);
  const lights = flown.flatMap((e) => (e.type === "light" ? [e] : []));
  const extras = flown.reduce((n, e) => n + (e.type === "bonus" ? e.pts : 0), 0);
  assert(lights.length === 6, `the ball goes down the column (${lights.length} pegs)`);
  assert(lights.every((e, i) => e.chain === i + 1 && e.pts === 10 * chainMult(i + 1)), "points follow the chain");
  assert(w.score === lights.reduce((n, e) => n + e.pts, 0) + extras, "the score is the pegs plus the bonuses");
  const goalBoard = createWorld(board([peg(240, 300, "goal"), farGoal()]));
  dropAt(goalBoard, 243, 250);
  assert(fly(goalBoard).some((e) => e.type === "light" && e.pts === 50), "a goal peg is worth more");
}

// ---- bonuses
{
  // Long chain.
  const many = Array.from({ length: 12 }, (_, i) => peg(100 + i * 24, 300));
  const w = createWorld(board([...many, peg(240, 200, "power", "bloom"), farGoal()]));
  dropAt(w, 243, 160);
  // Bloom lights its neighbours only; light the rest by hand to make a long chain.
  const evs: Ev[] = [];
  for (let i = 0; i < 20; i += 1) {
    step(w);
    evs.push(...drainEvents(w));
  }
  w.chain = 11;
  evs.push(...fly(w));
  assert(bonuses(evs).includes("chain"), "ten or more pegs in one shot is a long chain");

  // Far bank shot: two pegs lit far apart with nothing touched in between.
  const bank = createWorld(board([peg(60, 200), peg(420, 420), farGoal()]));
  const b = dropAt(bank, 60, 180, 0, 100);
  for (let i = 0; i < 400 && !bank.pegs[0]!.lit; i += 1) step(bank);
  assert(bank.pegs[0]!.lit, "first peg lit");
  Object.assign(b, { x: 420, y: 395, vx: 0, vy: 100 });
  assert(bonuses(fly(bank)).includes("bank"), "a far bank shot pays");

  // Catcher save: the ball comes back.
  const save = createWorld(board([farGoal()]));
  // Where the cup will be when a ball dropped from just above reaches it.
  const cx = catcherX(0.19);
  dropAt(save, cx, CATCH_Y - 30, 0, 100);
  const saved = fly(save);
  assert(bonuses(saved).includes("save") && saved.some((e) => e.type === "catch") && save.ballsLeft === 3, "landing in the cup returns the ball");
  const miss = createWorld(board([farGoal()]));
  dropAt(miss, cx > 240 ? 30 : 450, CATCH_Y - 30, 0, 100);
  assert(fly(miss).some((e) => e.type === "lost") && miss.ballsLeft === 2, "missing it does not");
  assert(catcherWidth({ wideShots: 1 }) > catcherWidth({ wideShots: 0 }), "the wide cup is wider");

  // Pattern cleared whole.
  const group = createWorld(board([peg(240, 300, "peg", null, 5), farGoal()]));
  dropAt(group, 243, 250);
  assert(bonuses(fly(group)).includes("group"), "clearing every peg of a pattern pays");

  // Last goal peg: slow motion, the board is won, spare balls become points.
  const last = createWorld(board([peg(240, 300, "goal")], 4));
  dropAt(last, 243, 250);
  const first = [];
  for (let i = 0; i < 80; i += 1) {
    step(last);
    first.push(...drainEvents(last));
  }
  assert(first.some((e) => e.type === "lastGoal") && last.slowmo > 0, "the last goal peg slows the moment down");
  const rest = [...first, ...fly(last)];
  assert(phase(last) === "won" && bonuses(rest).includes("lastGoal") && bonuses(rest).includes("spare"), "the board is won and spare balls pay");
  assert(rest.some((e) => e.type === "bonus" && e.id === "spare" && e.pts === 300 * last.ballsLeft), "300 a ball");
}

// ---- running out of balls ends the board, without clearing it
{
  const w = createWorld(board([farGoal()], 1));
  dropAt(w, 240, 500);
  fly(w);
  assert(phase(w) === "over" && w.goalsLeft === 1 && !shoot(w, 0), "no balls left: the board is over");
}

// ---- every power-up does its own thing
{
  const hitPower = (id: PowerId, extra: PegSpec[] = []): { w: World; evs: Ev[] } => {
    const w = createWorld(board([peg(240, 300, "power", id), ...extra, farGoal()], 3));
    dropAt(w, 243, 250);
    const evs: Ev[] = [];
    for (let i = 0; i < 60; i += 1) {
      step(w);
      evs.push(...drainEvents(w));
    }
    assert(evs.some((e) => e.type === "power" && e.id === id), `${id} triggers`);
    return { w, evs };
  };
  assert(hitPower("split").w.balls.length === 2, "split: two balls");
  const bloom = hitPower("bloom", [peg(280, 300), peg(240, 350), peg(400, 300)]).w;
  assert(bloom.pegs.filter((p) => p.lit).length === 3, "bloom: the pegs around it light, the far one does not");
  const guide = hitPower("guide").w;
  assert(guide.guide, "guide: the next preview is long");
  fly(guide);
  assert(previewPath(guide, 0.3, true).length > previewPath(guide, 0.3, false).length - 1 && shoot(guide, 0) && !guide.guide, "guide lasts one shot");
  assert(hitPower("heavy").w.balls[0]!.heavy > 0, "heavy: the ball ploughs on");
  {
    const w = createWorld(board([peg(240, 300), peg(240, 340), peg(240, 380), farGoal()]));
    const b = dropAt(w, 240, 270, 0, 300);
    b.heavy = 1;
    for (let i = 0; i < 60; i += 1) step(w);
    assert(w.pegs.filter((p) => p.lit).length === 3 && b.vy > 0, "a heavy ball goes straight through, lighting pegs");
  }
  const wide = hitPower("wide").w;
  fly(wide);
  assert(wide.wideShots === 3, "wide cup: for the next three shots");
  assert(hitPower("extra").w.ballsLeft === 3, "extra ball: one more");
  assert(hitPower("drift").w.balls[0]!.drift, "drift: low gravity");
  {
    const fall = (drift: boolean): number => {
      const w = createWorld(board([farGoal()]));
      const b = dropAt(w, 240, 100, 0, 0);
      b.drift = drift;
      for (let i = 0; i < 60; i += 1) step(w);
      return b.y;
    };
    assert(fall(true) < fall(false), "a drifting ball falls more slowly");
  }
  assert(hitPower("magnet").w.balls[0]!.magnet, "magnet: switched on");
  {
    const pass = (magnet: boolean): number => {
      const w = createWorld(board([peg(300, 300, "goal"), farGoal()]));
      const b = dropAt(w, 240, 200, 0, 150);
      b.magnet = magnet;
      for (let i = 0; i < 60; i += 1) step(w);
      return b.x;
    };
    assert(pass(true) > pass(false) + 1, "goal pegs pull a magnetised ball");
  }
  assert(POWER_IDS.length === 8, "eight power-ups");
}

// ---- aiming
{
  assert(clampAim(9) === MAX_AIM && clampAim(-9) === -MAX_AIM, "the aim is limited");
  const w = createWorld(runBoard(42, 2));
  const before = JSON.stringify(w);
  const path = previewPath(w, 0.4);
  assert(path.length >= 6 && path[0]! > LAUNCH_X && JSON.stringify(w) === before, "the preview shows a path and touches nothing");
  assert(previewPath(w, 0.4, true).length >= path.length, "the long preview goes further");
  const right = simulateShot(w, 0.9);
  assert(JSON.stringify(w) === before && right.shots === 1, "a simulated shot leaves the world alone");
}

// ---- the same board and the same shots give the same result
{
  const play = (): World => {
    const w = createWorld(runBoard(2024, 5));
    const angles = [0.3, -0.7, 1.1, -0.2, 0.55, -1.0, 0.05, 0.8, -0.45, 0.2, -0.9, 0.65];
    for (const a of angles) {
      if (w.phase !== "aim") break;
      // Wait a little between shots, as a player would.
      for (let i = 0; i < 37; i += 1) step(w);
      shoot(w, a);
      while (phase(w) === "fly") step(w);
    }
    w.events = [];
    return w;
  };
  assert(JSON.stringify(play()) === JSON.stringify(play()), "play is deterministic");
}

// ---- a saved board resumes: cleared pegs stay gone and are not paid twice
{
  const b = runBoard(7, 3);
  const w = createWorld(b);
  shoot(w, 0.2);
  fly(w);
  const left = new Set(w.pegs.map((p) => p.id));
  const cleared = b.pegs.filter((p) => !left.has(p.id)).map((p) => p.id);
  assert(cleared.length > 0, "the shot cleared something");
  const again = createWorld(b, { ballsLeft: w.ballsLeft, score: w.score, cleared, wideShots: w.wideShots, guide: w.guide });
  assert(again.pegs.length === w.pegs.length && again.score === w.score && again.ballsLeft === w.ballsLeft && again.goalsLeft === w.goalsLeft, "the board comes back as it was");
  assert(JSON.stringify(again.groupsDone.slice().sort()) === JSON.stringify(w.groupsDone.slice().sort()), "patterns already paid stay paid");
}

// ---- real time becomes whole steps; fast-forward runs more of them
{
  const w = createWorld(board([farGoal()]));
  const advance = createStepper();
  assert(advance(w, DT * 2.5) === 2 && advance(w, DT * 0.5) === 1, "whole steps, the rest carried over");
  assert(advance(w, DT * 2, 3) === 6, "three times the speed, three times the steps");
  assert(advance(w, 10) <= Math.ceil(0.1 / DT) + 1, "a long pause does not fast-forward the board");
  assert(WORLD_H > CATCH_Y, "the cup is on the board");
}

console.log("pegs engine selftest ok");
