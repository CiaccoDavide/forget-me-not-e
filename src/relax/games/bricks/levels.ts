/**
 * Inkbreak (#133, #151) level data. Rows of 10 cells:
 * `.` empty · `1` normal brick · `2` two-hit brick · `#` unbreakable ·
 * `*` explosive (damages its neighbours) · `+` carrier (always drops a
 * power-up) · `~` moving (slides along its row, two hits).
 * Layouts are our own; nothing is taken from another game.
 */
export const LEVELS: string[][] = [
  ["..........", "1111111111", "1111+11111", "1111111111"],
  ["1.1.1.1.1.", ".1.1.1.1.1", "1.1.1.1.1.", ".1.1.1.1.1", "1111*11111"],
  ["2222222222", "1111111111", ".~......~.", "1111111111", "11+1111+11"],
  ["....11....", "...1221...", "..12**21..", ".12222221.", "1111111111"],
  ["1111..1111", "1.+1..1+.1", "1..1##1..1", "1111..1111", "..~....~..", "2222222222"],
  ["2.2.2.2.2.", "1111*11111", "#........#", "1111111111", ".2.2.2.2.2", "111*11*111"],
  ["1........1", "11......11", "121.~..121", "1221..1221", "12*21.2*21", "1111111111"],
  ["##......##", "2222222222", "1.1.+.1.1.", "2222222222", ".1.1.1.1.1", "1*111111*1"],
  ["1212121212", "2121*12121", "..#....#..", "1212121212", "2121212121", "1111111111", ".~......~.", "#.#.##.#.#"],
  ["2222222222", "2........2", "2.111111.2", "2.1#**#1.2", "2.111111.2", "2........2", "2222+22222"],
  ["*1*1*1*1*1", "1111111111", "~........~", "2222222222", "1*1*1*1*1*"],
  ["#1111111+#", "#1*1111*1#", "#11122111#", "..~....~..", "#1*1111*1#", "#+1111111#"],
  ["..2....2..", ".2*2..2*2.", "2*+*22*+*2", ".2*2..2*2.", "..2....2..", "~........~"],
  ["1111111111", "#.#.#.#.#.", "~........~", ".#.#.#.#.#", "*2*2*2*2*2", "2+2222222+"],
];

/** Endless mode after the hand-made levels: seeded rows that get denser. */
export function endlessLevel(level: number, rand: () => number): string[] {
  const rows = Math.min(8, 4 + Math.floor((level - LEVELS.length) / 2));
  const out: string[] = [];
  for (let r = 0; r < rows; r += 1) {
    let half = "";
    for (let c = 0; c < 5; c += 1) {
      const x = rand();
      half +=
        x < 0.12 ? "." : x < 0.56 ? "1" : x < 0.85 ? "2" : x < 0.91 ? "*" : x < 0.95 ? "+" : "#";
    }
    // Mirror for a tidy, readable layout.
    out.push(half + half.split("").reverse().join(""));
  }
  // Never an all-solid or empty board.
  if (!out.some((row) => /[12*+]/.test(row))) out[0] = "1111111111";
  // Half the time, a pair of moving bricks patrols below the pile.
  if (rand() < 0.5) out.push(".~......~.");
  return out;
}
