/**
 * Run: npx --yes vite-node src/relax/daily.selftest.ts
 * Daily challenges (#154): same board all day, different per day and variant.
 */
import { dailySeed } from "./daily";
import { SIZES as GRID_SIZES, createBoard, reveal } from "./games/grid/engine";
import { deal } from "./games/pairs/engine";
import { dailySeed as sudokuDailySeed } from "./games/sudoku/engine";
import { formatBest } from "./registry";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

assert(dailySeed("2026-11-11", "pairs:m") === dailySeed("2026-11-11", "pairs:m"), "stable within a day");
assert(dailySeed("2026-11-11", "pairs:m") !== dailySeed("2026-11-12", "pairs:m"), "changes with the day");
assert(dailySeed("2026-11-11", "pairs:m") !== dailySeed("2026-11-11", "pairs:l"), "changes with the variant");
// Sudoku's daily puzzles keep the seeds they had before the helper was shared.
assert(sudokuDailySeed("2026-11-11", "easy") === dailySeed("2026-11-11", "easy"), "sudoku seed unchanged");

// Pairs: the daily deal is the same cards in the same places.
const faces = (seed: number) => deal(8, seed).cards.map((c) => c.face).join();
assert(faces(dailySeed("2026-11-11", "pairs:m")) === faces(dailySeed("2026-11-11", "pairs:m")), "same daily deal");
assert(faces(dailySeed("2026-11-11", "pairs:m")) !== faces(dailySeed("2026-11-12", "pairs:m")), "new deal tomorrow");

// Clear the meadow: the daily board opens the centre cell, so the layout is
// the same for everyone, already in play, and nothing has blown up.
const dailyBoard = (day: string) => {
  const size = GRID_SIZES.small;
  const centre = Math.floor(size.h / 2) * size.w + Math.floor(size.w / 2);
  return reveal(createBoard(size, dailySeed(day, "grid:small"), true), centre);
};
const a = dailyBoard("2026-11-11");
const b = dailyBoard("2026-11-11");
const mines = (x: typeof a) => x.cells.map((c) => (c.mine ? 1 : 0)).join("");
assert(a.state === "playing" && a.cells.some((c) => c.open), "daily board starts in play with cells open");
assert(mines(a) === mines(b), "same daily board all day");
assert(mines(a) !== mines(dailyBoard("2026-11-12")), "new board tomorrow");

// Best result formatting in the hub and the game frame.
assert(formatBest({}, 42) === "42", "plain numbers stay as they are");
assert(formatBest({ bestKind: "time" }, 75) === "1:15" && formatBest({ bestKind: "time" }, 9) === "0:09", "seconds read as m:ss");

console.log("relax daily selftest ok");
