/**
 * Run: npx --yes vite-node src/relax/games/pegs/generate.selftest.ts
 * Pebblefall (#178): 500 seeded boards are solvable; same seed → same board.
 */
import { boardSolvable, generate, POWER_KINDS } from "./generate";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const a = generate(42, 3);
const b = generate(42, 3);
assert(JSON.stringify(a) === JSON.stringify(b), "same seed → same board");
assert(a.pegs.some((p) => p.goal), "has goals");
assert(boardSolvable(a.pegs), "seed 42 solvable");

let ok = 0;
for (let i = 0; i < 500; i += 1) {
  const board = generate((i * 2654435761) >>> 0, 1 + (i % 12));
  assert(boardSolvable(board.pegs), `board ${i} not solvable`);
  assert(board.pegs.length >= 12 && board.pegs.length <= 90, `board ${i} peg count`);
  assert(board.balls >= 3, `board ${i} balls`);
  ok += 1;
}
assert(ok === 500, "expected 500");

const withPowers = generate(99, 8);
assert(
  withPowers.pegs.some((p) => p.power && POWER_KINDS.includes(p.power)),
  "harder boards carry power pegs",
);

console.log("pegs generate selftest ok (500 boards)");
