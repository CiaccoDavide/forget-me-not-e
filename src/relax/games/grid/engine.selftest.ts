/**
 * Run: npx --yes vite-node src/relax/games/grid/engine.selftest.ts
 *
 * Clear the meadow (#132): safe first reveal, flood reveal, chord, win/lose,
 * and no-guess boards that the solver can really finish.
 */
import {
  SIZES,
  chord,
  createBoard,
  flagsLeft,
  generateLayout,
  neighbors,
  reveal,
  solvableWithoutGuessing,
  toggleFlag,
  type Board,
} from "./engine";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// --- neighbours
assert(neighbors(3, 3, 0).sort().join() === "1,3,4", "corner");
assert(neighbors(3, 3, 4).length === 8, "centre");
assert(neighbors(3, 3, 5).sort((a, b) => a - b).join() === "1,2,4,7,8", "edge");

// --- first reveal is always safe and opens an area, for many seeds and spots
for (const id of ["small", "medium", "large"] as const) {
  const size = SIZES[id];
  for (let seed = 1; seed <= 40; seed += 1) {
    const first = (seed * 7919) % (size.w * size.h);
    const b = reveal(createBoard(size, seed), first);
    assert(b.state === "playing" || b.state === "won", `${id} seed ${seed}: first reveal lost`);
    assert(b.cells.filter((c) => c.mine).length === size.mines, `${id}: mine count`);
    assert(!b.cells[first]!.mine && b.cells[first]!.adj === 0, `${id}: first cell is a blank`);
    assert(b.cells.filter((c) => c.open).length >= 4, `${id}: opens an area`);
    for (const j of neighbors(size.w, size.h, first)) assert(b.cells[j]!.open, "neighbours of a blank open");
  }
}

// --- same seed + same first cell → same board
const a1 = reveal(createBoard(SIZES.small, 42), 40);
const a2 = reveal(createBoard(SIZES.small, 42), 40);
assert(JSON.stringify(a1) === JSON.stringify(a2), "deterministic");

// --- hand-made board:  M . .      adj: M 1 0
//                       . . .           1 1 0
//                       . . .           0 0 0
function custom(w: number, h: number, mines: number[]): Board {
  const layout = Array.from({ length: w * h }, (_, i) => mines.includes(i));
  return {
    w,
    h,
    mines: mines.length,
    seed: 0,
    noGuess: false,
    state: "playing",
    hit: null,
    cells: layout.map((mine, i) => ({
      mine,
      adj: neighbors(w, h, i).filter((j) => layout[j]).length,
      open: false,
      flag: false,
    })),
  };
}
let b = custom(3, 3, [0]);
b = reveal(b, 8);
assert(b.state === "won", "flood from a blank clears the board");
assert(b.cells[0]!.flag && !b.cells[0]!.open, "winning flags the mine");
assert(b.cells.filter((c) => c.open).length === 8, "all safe cells open");

b = reveal(custom(3, 3, [0]), 1);
assert(b.state === "playing" && b.cells.filter((c) => c.open).length === 1, "a number opens only itself");
const lost = reveal(b, 0);
assert(lost.state === "lost" && lost.hit === 0, "revealing a mine loses");
assert(reveal(lost, 5) === lost && toggleFlag(lost, 5) === lost, "no moves after the end");

// --- flags block reveal; chord needs matching flags
b = custom(3, 3, [0]);
b = reveal(b, 4); // centre "1"
b = toggleFlag(b, 0);
assert(flagsLeft(b) === 0, "flag count");
assert(reveal(b, 0) === b || !reveal(b, 0).cells[0]!.open, "flagged cell does not open");
const chorded = chord(b, 4);
assert(chorded.state === "won", "chord opens the rest");
assert(chord(toggleFlag(b, 0), 4).cells.filter((c) => c.open).length === 1, "chord without matching flags does nothing");
// wrong flag + chord = lose
let w = custom(3, 3, [0]);
w = reveal(w, 4);
w = toggleFlag(w, 1);
assert(chord(w, 4).state === "lost", "chord on a wrong flag hits the mine");
assert(toggleFlag(toggleFlag(custom(3, 3, [0]), 2), 2).cells[2]!.flag === false, "flag toggles");

// --- solver soundness on tiny boards: whenever it says "no guessing needed",
// an exhaustive reasoner (every mine placement consistent with the open
// clues and the mine count) must agree.
function bruteSolvable(w: number, h: number, layout: boolean[], first: number): boolean {
  const n = w * h;
  const total = layout.filter(Boolean).length;
  const adj = layout.map((_, i) => neighbors(w, h, i).filter((j) => layout[j]).length);
  const open = new Set<number>();
  const flood = (start: number) => {
    const stack = [start];
    while (stack.length) {
      const i = stack.pop()!;
      if (open.has(i)) continue;
      open.add(i);
      if (adj[i] === 0) for (const j of neighbors(w, h, i)) stack.push(j);
    }
  };
  flood(first);
  for (;;) {
    const unknown = [...Array(n).keys()].filter((i) => !open.has(i));
    if (unknown.length === total) return true;
    const everMine = new Set<number>();
    const pick: number[] = [];
    const walk = (from: number) => {
      if (pick.length === total) {
        const mines = new Set(pick);
        for (const i of open) {
          if (neighbors(w, h, i).filter((j) => mines.has(j)).length !== adj[i]) return;
        }
        for (const m of pick) everMine.add(m);
        return;
      }
      for (let k = from; k < unknown.length; k += 1) {
        pick.push(unknown[k]!);
        walk(k + 1);
        pick.pop();
      }
    };
    walk(0);
    const safe = unknown.filter((i) => !everMine.has(i));
    if (safe.length === 0) return false;
    for (const i of safe) flood(i);
  }
}
assert(solvableWithoutGuessing(4, 1, [false, false, false, true], 0), "trivial strip");
let yes = 0;
let bruteNo = 0;
for (let seed = 1; seed <= 300; seed += 1) {
  const board = createBoard({ w: 5, h: 4, mines: 4 }, seed, false);
  const first = seed % 20;
  const { layout } = generateLayout(board, first);
  const fast = solvableWithoutGuessing(5, 4, layout, first);
  const brute = bruteSolvable(5, 4, layout, first);
  if (fast) {
    yes += 1;
    assert(brute, `seed ${seed}: solver claimed a guess-free board that needs a guess`);
  }
  if (!brute) bruteNo += 1;
}
assert(yes > 50, `solver should clear many small boards (cleared ${yes})`);
assert(bruteNo > 0, "some small boards really do need a guess");

// --- no-guess generation yields boards the solver finishes, at every size
for (const id of ["small", "medium", "large"] as const) {
  const size = SIZES[id];
  let solved = 0;
  const tries = id === "large" ? 4 : 8;
  for (let seed = 1; seed <= tries; seed += 1) {
    const first = Math.floor(size.h / 2) * size.w + Math.floor(size.w / 2);
    const board = createBoard(size, seed * 101, true);
    const { layout } = generateLayout(board, first);
    if (solvableWithoutGuessing(size.w, size.h, layout, first)) solved += 1;
    // Playing it: reveal(first) must use the same solvable layout.
    const played = reveal(board, first);
    assert(
      played.cells.every((c, i) => c.mine === layout[i]),
      `${id}: reveal uses the generated layout`,
    );
  }
  assert(solved === tries, `${id}: only ${solved}/${tries} no-guess boards were solvable`);
}

// --- independent check of the solver's "yes": replay its logic through the
// real game by only ever revealing cells a human could prove safe is covered
// by the generation test above; here make sure "no" happens too.
let unsolvable = 0;
for (let seed = 1; seed <= 60; seed += 1) {
  const size = SIZES.medium;
  const first = 0;
  const layout = generateLayout(createBoard(size, seed, false), first).layout;
  if (!solvableWithoutGuessing(size.w, size.h, layout, first)) unsolvable += 1;
}
assert(unsolvable > 0, "random boards are not all guess-free, so the filter does something");

console.log("grid engine selftest ok");
