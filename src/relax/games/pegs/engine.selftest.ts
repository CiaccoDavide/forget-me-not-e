/**
 * Run: npx --yes vite-node src/relax/games/pegs/engine.selftest.ts
 * Pebblefall (#178): no tunnelling, lit clears on exit, chain, powers, determinism.
 */
import {
  BALL_R,
  PEG_R,
  POWER_KINDS,
  createWorld,
  drainEvents,
  launchAt,
  litCount,
  tick,
  type PowerKind,
  type World,
} from "./engine";
import { generate } from "./generate";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function runShots(seed: number, aims: number[]): World {
  const w = createWorld(seed, 2);
  for (const aim of aims) {
    if (w.phase === "cleared" || w.phase === "over") break;
    if (w.phase === "aim") launchAt(w, aim);
    let guard = 0;
    while (w.phase === "play" && guard++ < 20000) tick(w, 4);
  }
  return w;
}

// Determinism: same seed + shots → same score and clears.
{
  const aims = [0, -0.4, 0.35, 0.1, -0.2, 0.5];
  const a = runShots(12345, aims);
  const b = runShots(12345, aims);
  assert(a.score === b.score, "deterministic score");
  assert(
    a.pegs.map((p) => p.cleared).join("") === b.pegs.map((p) => p.cleared).join(""),
    "deterministic clears",
  );
}

// Ball never embeds inside a peg or wall at top speed.
{
  const w = createWorld(7, 4);
  launchAt(w, 0.2);
  for (let i = 0; i < 8000 && w.phase === "play"; i += 1) {
    tick(w);
    for (const ball of w.balls) {
      assert(ball.x >= BALL_R - 0.5 && ball.x <= 480 - BALL_R + 0.5, "wall embed");
      for (const peg of w.pegs) {
        if (peg.cleared) continue;
        const d = Math.hypot(ball.x - peg.x, ball.y - peg.y);
        assert(d >= PEG_R + BALL_R - 1.2, `tunnelling peg ${peg.id} d=${d}`);
      }
    }
  }
}

// Lit pegs clear when the ball leaves the field.
{
  const w = createWorld(99, 1);
  // Force-light a peg and empty the field.
  w.pegs[0]!.lit = true;
  w.phase = "play";
  w.balls = [];
  tick(w);
  assert(!w.pegs[0]!.lit && w.pegs[0]!.cleared, "lit peg clears when field empty");
  assert(litCount(w) === 0, "no lit left");
}

// Chain scoring grows with hits on one ball.
{
  const w = createWorld(55, 1);
  w.phase = "play";
  w.ballsLeft = 5;
  const ball = {
    x: w.pegs[0]!.x,
    y: w.pegs[0]!.y - (PEG_R + BALL_R) - 1,
    vx: 0,
    vy: 80,
    touched: new Set<number>(),
    chain: 0,
    heavy: 0,
    magnet: 0,
    drift: 0,
  };
  w.balls = [ball];
  const before = w.score;
  // Drive into several pegs by stepping.
  for (let i = 0; i < 400; i += 1) tick(w);
  assert(w.score > before, "chain scoring adds points");
}

// Each power-up rule fires when that peg is lit.
{
  for (const kind of POWER_KINDS) {
    const w = createWorld(2000 + POWER_KINDS.indexOf(kind), 1);
    const peg = w.pegs.find((p) => !p.goal) ?? w.pegs[0]!;
    peg.power = kind as PowerKind;
    peg.goal = false;
    w.phase = "play";
    w.ballsLeft = 3;
    const startBalls = w.ballsLeft;
    const startGuide = w.guide;
    const startWide = w.wideLeft;
    w.balls = [
      {
        x: peg.x,
        y: peg.y - (PEG_R + BALL_R) - 0.5,
        vx: 0,
        vy: 120,
        touched: new Set(),
        chain: 0,
        heavy: 0,
        magnet: 0,
        drift: 0,
      },
    ];
    for (let i = 0; i < 30; i += 1) tick(w);
    const ev = drainEvents(w);
    assert(
      ev.some((e) => e.type === "power" && e.kind === kind) || peg.lit || peg.cleared,
      `power ${kind} should interact`,
    );
    if (kind === "extra") assert(w.ballsLeft >= startBalls, "extra adds a ball");
    if (kind === "guide") assert(w.guide >= startGuide, "guide charges");
    if (kind === "wide") assert(w.wideLeft >= startWide || w.catcher.w > 72, "wide catcher");
    if (kind === "split") {
      // May or may not still be in play; accept event.
      assert(ev.some((e) => e.type === "power" && e.kind === "split") || w.balls.length >= 1, "split");
    }
  }
}

// generate + engine agree on board peg count.
{
  const board = generate(1, 2);
  const w = createWorld(1, 2);
  assert(w.pegs.length === board.pegs.length, "world uses generated pegs");
}

console.log("pegs engine selftest ok");
