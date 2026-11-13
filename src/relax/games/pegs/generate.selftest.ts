/**
 * Run: npx --yes vite-node src/relax/games/pegs/generate.selftest.ts
 * Inkfall (#178): 500 generated boards are well-formed, can be finished,
 * and come out the same for the same seed.
 */
import { BALL_R, BUMPER_R, PEG_R, POWER_IDS, createWorld, step } from "./engine";
import { FIELD, MAX_PEGS, MIN_GAP, MIN_PEGS, ballCount, generate, goalCount, reachable, runBoard } from "./generate";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const BOARDS = 500;
let moving = 0;
let bumpers = 0;
const powersSeen = new Set<string>();
for (let i = 0; i < BOARDS; i += 1) {
  const seed = (i * 2654435761) >>> 0;
  const difficulty = 1 + (i % 12);
  const board = generate(seed, difficulty);
  const tag = `board ${i} (seed ${seed}, difficulty ${difficulty})`;

  const pegs = board.pegs.filter((p) => p.kind !== "bumper");
  assert(pegs.length >= MIN_PEGS && pegs.length <= MAX_PEGS, `${tag}: ${pegs.length} pegs`);
  assert(new Set(board.pegs.map((p) => p.id)).size === board.pegs.length, `${tag}: peg ids are unique`);
  assert(board.balls === ballCount(difficulty) && board.balls >= 6, `${tag}: balls`);

  const goals = board.pegs.filter((p) => p.kind === "goal");
  assert(goals.length === goalCount(difficulty), `${tag}: ${goals.length} goal pegs`);
  const powers = board.pegs.filter((p) => p.kind === "power");
  assert(powers.length === 4 && new Set(powers.map((p) => p.power)).size === 4, `${tag}: four different power-ups`);
  for (const p of powers) powersSeen.add(p.power!);

  // Every goal peg can be hit by some launch angle.
  const can = reachable(board);
  for (const g of goals) assert(can.has(g.id), `${tag}: goal peg ${g.id} cannot be reached`);

  // A ball always fits between two pegs that stand still, and nothing leaves the field.
  const fixed = board.pegs.filter((p) => !p.motion);
  for (let a = 0; a < fixed.length; a += 1) {
    const p = fixed[a]!;
    assert(p.x >= FIELD.left - 0.01 && p.x <= FIELD.right + 0.01 && p.y >= FIELD.top - 0.01 && p.y <= FIELD.bottom + 0.01, `${tag}: peg ${p.id} is off the field`);
    for (let b = a + 1; b < fixed.length; b += 1) {
      const q = fixed[b]!;
      const free = Math.hypot(p.x - q.x, p.y - q.y) - (p.kind === "bumper" ? BUMPER_R : PEG_R) - (q.kind === "bumper" ? BUMPER_R : PEG_R);
      assert(free >= 2 * BALL_R, `${tag}: pegs ${p.id} and ${q.id} leave ${free.toFixed(1)} px`);
    }
  }
  // Moving pegs never close the gap to a fixed one either.
  if (board.pegs.some((p) => p.motion)) {
    moving += 1;
    const w = createWorld(board);
    for (let s = 0; s < 1500; s += 1) {
      step(w);
      if (s % 25 !== 0) continue;
      for (const m of w.pegs) {
        if (!m.motion) continue;
        assert(m.x >= 0 && m.x <= 480 && m.y >= FIELD.top - 80, `${tag}: moving peg ${m.id} leaves the board`);
        for (const q of w.pegs) {
          if (q.motion) continue;
          assert(Math.hypot(m.x - q.x, m.y - q.y) - m.r - q.r >= 2 * BALL_R, `${tag}: moving peg ${m.id} closes on ${q.id}`);
        }
      }
    }
  }
  if (board.pegs.some((p) => p.kind === "bumper")) bumpers += 1;

  // The same seed gives the same board.
  if (i % 10 === 0) assert(JSON.stringify(generate(seed, difficulty)) === JSON.stringify(board), `${tag}: not deterministic`);
}
assert(MIN_GAP >= 2 * PEG_R + 2 * BALL_R, "the gap leaves room for a ball");
assert(moving > BOARDS * 0.2 && bumpers > BOARDS * 0.1, `later boards move (${moving}) and have bumpers (${bumpers})`);
assert(powersSeen.size === POWER_IDS.length, "every power-up turns up");

// Difficulty rises gently: more goal pegs, fewer balls, moving parts only later.
assert(goalCount(1) < goalCount(5) && goalCount(40) === goalCount(60), "goal pegs grow, then level off");
assert(ballCount(1) > ballCount(8) && ballCount(99) >= 6, "balls shrink, never below six");
for (let s = 0; s < 30; s += 1) assert(!generate(s, 1).pegs.some((p) => p.motion || p.kind === "bumper"), "the first boards stand still");

// An endless run: each board differs, and is the same on reload.
assert(JSON.stringify(runBoard(5, 1)) !== JSON.stringify(runBoard(5, 2)), "boards of a run differ");
assert(JSON.stringify(runBoard(5, 3)) === JSON.stringify(runBoard(5, 3)) && runBoard(5, 3).difficulty === 3, "a run's board is reproducible");

console.log(`pegs generate selftest ok (${BOARDS} boards, ${moving} with moving parts, ${bumpers} with bumpers)`);
