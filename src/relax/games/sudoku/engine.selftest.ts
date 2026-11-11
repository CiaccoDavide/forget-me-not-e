/**
 * Run: npx --yes vite-node src/relax/games/sudoku/engine.selftest.ts
 *
 * Sudoku (#134): every generated puzzle has exactly one solution, and the
 * daily puzzle is the same every time it is asked for.
 */
import {
  CLUES,
  PEERS,
  conflicts,
  countSolutions,
  dailySeed,
  generate,
  hint,
  isSolved,
  solve,
  type Difficulty,
} from "./engine";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(PEERS.every((p) => p.length === 20), "each cell has 20 peers");

for (const difficulty of ["easy", "medium", "hard"] as Difficulty[]) {
  for (let seed = 1; seed <= 12; seed += 1) {
    const { puzzle, solution } = generate(seed * 7919, difficulty);
    assert(isSolved(solution), `${difficulty} ${seed}: solution valid`);
    assert(countSolutions(puzzle, 2) === 1, `${difficulty} ${seed}: exactly one solution`);
    assert(puzzle.every((v, i) => v === 0 || v === solution[i]), "clues come from the solution");
    const clues = puzzle.filter(Boolean).length;
    // Removal stops early when no more cells can go without losing uniqueness.
    assert(clues >= CLUES[difficulty] && clues <= CLUES[difficulty] + 8, `${difficulty} ${seed}: ${clues} clues`);
    assert(JSON.stringify(solve(puzzle)) === JSON.stringify(solution), "solver finds the solution");
  }
}

// Deterministic, and different per day / difficulty.
const a = generate(dailySeed("2026-11-11", "medium"), "medium");
const b = generate(dailySeed("2026-11-11", "medium"), "medium");
assert(JSON.stringify(a) === JSON.stringify(b), "daily puzzle deterministic");
assert(dailySeed("2026-11-11", "medium") !== dailySeed("2026-11-12", "medium"), "seed changes by day");
assert(dailySeed("2026-11-11", "medium") !== dailySeed("2026-11-11", "hard"), "seed changes by difficulty");

// Conflicts and solved state.
const g = a.solution.slice();
assert(conflicts(g).size === 0 && isSolved(g), "solved grid has no conflicts");
g[0] = g[1]!;
assert(conflicts(g).has(0) && conflicts(g).has(1) && !isSolved(g), "duplicate in a row is a conflict");
assert(!isSolved(a.puzzle), "unfinished puzzle is not solved");

// An empty grid has many solutions; a contradictory one has none.
assert(countSolutions(Array(81).fill(0), 2) === 2, "limit respected");
// Cell 0 has no digit left: 1–8 in its row, 9 in its column.
const bad = Array(81).fill(0);
for (let d = 1; d <= 8; d += 1) bad[d] = d;
bad[9] = 9;
assert(solve(bad) === null && countSolutions(bad, 2) === 0, "contradiction detected");

// Hint gives a correct digit and finishes the puzzle when followed.
const values = a.puzzle.slice();
for (let n = 0; n < 81; n += 1) {
  const h = hint(values, a.solution);
  if (!h) break;
  assert(a.solution[h.idx] === h.digit, "hint digit is right");
  values[h.idx] = h.digit;
}
assert(isSolved(values), "following hints solves the puzzle");
values[3] = values[3] === 1 ? 2 : 1;
assert(hint(values, a.solution)?.idx === 3, "hint points at a wrong cell");

console.log("sudoku engine selftest ok");
