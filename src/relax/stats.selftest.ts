/**
 * Run: npx --yes vite-node src/relax/stats.selftest.ts
 *
 * Relax state (#129): a missing or corrupt stats file resets cleanly, and
 * results update plays / streak / best the way the hub shows them.
 */
import {
  emptyGameStats,
  emptyRelaxState,
  gameStats,
  normalizeRelaxState,
  recordResult,
  withGame,
} from "./stats";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Corrupt / missing input → clean state.
for (const bad of [null, undefined, "x", 3, [], { games: [] }, { games: { a: 1 } }]) {
  assert(same(normalizeRelaxState(bad), emptyRelaxState()), `bad input ${JSON.stringify(bad)}`);
}

// Prefs default off; only literal true enables.
assert(!normalizeRelaxState({ prefs: { offerOnBreak: "yes" } }).prefs.offerOnBreak, "pref strict");
assert(normalizeRelaxState({ prefs: { offerOnBreak: true } }).prefs.offerOnBreak, "pref on");

// Fun fact prefs (#130): on by default, muted categories de-duplicated.
assert(emptyRelaxState().prefs.funFactOnBrief, "fun fact on by default");
assert(!normalizeRelaxState({ prefs: { funFactOnBrief: false } }).prefs.funFactOnBrief, "fun fact off");
assert(
  same(
    normalizeRelaxState({ prefs: { mutedFactCategories: ["space", 3, "space", ""] } }).prefs
      .mutedFactCategories,
    ["space"],
  ),
  "muted categories sanitised",
);

// Field sanitising.
const dirty = normalizeRelaxState({
  games: {
    g: { plays: -2, wins: "3", best: "abc", streak: 4, maxStreak: 1, lastPlayedDay: "soon", progress: { a: 1 } },
  },
});
const g = dirty.games.g!;
assert(g.plays === 0 && g.wins === 3, "counts clamp");
assert(g.best === null, "bad best dropped");
assert(g.maxStreak === 4, "maxStreak never below streak");
assert(g.lastPlayedDay === null, "bad day dropped");
assert(same(g.progress, { a: 1 }), "progress kept");

// Round trip is stable.
assert(same(normalizeRelaxState(JSON.parse(JSON.stringify(dirty))), dirty), "round trip");

// Results.
let s = emptyGameStats();
s = { ...s, progress: { board: 1 } };
s = recordResult(s, { won: true, score: 50, day: "2026-01-01" });
assert(s.plays === 1 && s.wins === 1 && s.streak === 1 && s.best === 50, "first win");
assert(s.progress === null, "finishing clears progress");
s = recordResult(s, { won: true, score: 40, day: "2026-01-02" });
assert(s.best === 50 && s.streak === 2 && s.maxStreak === 2, "higher is better by default");
s = recordResult(s, { won: false, score: 999, day: "2026-01-03" });
assert(s.streak === 0 && s.maxStreak === 2 && s.best === 50 && s.plays === 3, "loss resets streak, keeps best");
assert(s.lastPlayedDay === "2026-01-03", "day recorded");

let t = recordResult(emptyGameStats(), { won: true, score: 90, lowerIsBetter: true });
t = recordResult(t, { won: true, score: 70, lowerIsBetter: true });
t = recordResult(t, { won: true, score: 80, lowerIsBetter: true });
assert(t.best === 70, "lower is better keeps the minimum");

// withGame / gameStats.
const st = withGame(emptyRelaxState(), "x", s);
assert(gameStats(st, "x") === s, "stored");
assert(same(gameStats(st, "missing"), emptyGameStats()), "unknown game → empty stats");
assert(same(emptyRelaxState().games, {}), "withGame does not mutate");

console.log("relax stats selftest ok");
