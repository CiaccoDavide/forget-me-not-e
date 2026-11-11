/**
 * Inkbreak (#133) level data. Rows of 10 cells:
 * `.` empty · `1` normal brick · `2` two-hit brick · `#` unbreakable.
 * Layouts are our own; nothing is taken from another game.
 */
export const LEVELS: string[][] = [
  ["..........", "1111111111", "1111111111", "1111111111"],
  ["1.1.1.1.1.", ".1.1.1.1.1", "1.1.1.1.1.", ".1.1.1.1.1", "1111111111"],
  ["2222222222", "1111111111", "..........", "1111111111", "1111111111"],
  ["....11....", "...1221...", "..122221..", ".12222221.", "1111111111"],
  ["1111..1111", "1..1..1..1", "1..1##1..1", "1111..1111", "..........", "2222222222"],
  ["2.2.2.2.2.", "1111111111", "#........#", "1111111111", ".2.2.2.2.2", "1111111111"],
  ["1........1", "11......11", "121....121", "1221..1221", "12221.2221", "1111111111"],
  ["##......##", "2222222222", "1.1.1.1.1.", "2222222222", ".1.1.1.1.1", "1111111111"],
  ["1212121212", "2121212121", "..#....#..", "1212121212", "2121212121", "1111111111", "..........", "#.#.##.#.#"],
  ["2222222222", "2........2", "2.111111.2", "2.1####1.2", "2.111111.2", "2........2", "2222222222"],
];

/** Endless mode after the hand-made levels: seeded rows that get denser. */
export function endlessLevel(level: number, rand: () => number): string[] {
  const rows = Math.min(8, 4 + Math.floor((level - LEVELS.length) / 2));
  const out: string[] = [];
  for (let r = 0; r < rows; r += 1) {
    let half = "";
    for (let c = 0; c < 5; c += 1) {
      const x = rand();
      half += x < 0.12 ? "." : x < 0.62 ? "1" : x < 0.95 ? "2" : "#";
    }
    // Mirror for a tidy, readable layout.
    out.push(half + half.split("").reverse().join(""));
  }
  // Never an all-solid or empty board.
  if (!out.some((row) => /[12]/.test(row))) out[0] = "1111111111";
  return out;
}
