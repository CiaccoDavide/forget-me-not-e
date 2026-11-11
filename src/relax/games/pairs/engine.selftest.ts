/**
 * Run: npx --yes vite-node src/relax/games/pairs/engine.selftest.ts
 * Memory pairs (#134): deck, matching and mismatch handling.
 */
import { SIZES, deal, flip, isDone, settle } from "./engine";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

for (const size of Object.values(SIZES)) assert((size.cols * size.rows) % 2 === 0, "even card count");

const d = deal(8, 42);
assert(d.cards.length === 16, "two cards per face");
for (let f = 0; f < 8; f += 1) assert(d.cards.filter((c) => c.face === f).length === 2, `face ${f} twice`);
assert(JSON.stringify(deal(8, 42)) === JSON.stringify(d), "deterministic deal");
assert(JSON.stringify(deal(8, 43)) !== JSON.stringify(d), "seed changes the deal");

const at = (face: number) => d.cards.map((c, i) => (c.face === face ? i : -1)).filter((i) => i >= 0);
const [a0, a1] = at(0) as [number, number];
const [b0] = at(1) as [number, number];

// Match.
let s = flip(d, a0);
assert(s.open.length === 1 && s.moves === 0, "first flip is not a move");
assert(flip(s, a0) === s || flip(s, a0).open.length === 1, "flipping the same card does nothing");
s = flip(s, a1);
assert(s.cards[a0]!.matched && s.cards[a1]!.matched && s.open.length === 0 && s.moves === 1, "pair matched");

// Mismatch stays visible until settled or the next flip.
let m = flip(flip(d, a0), b0);
assert(m.open.length === 2 && m.cards[a0]!.up && m.cards[b0]!.up && m.moves === 1, "mismatch shown");
const next = flip(m, a1);
assert(!next.cards[b0]!.up && next.cards[a1]!.up && !next.cards[a0]!.up, "next flip hides the mismatch first");
m = settle(m);
assert(!m.cards[a0]!.up && !m.cards[b0]!.up && m.open.length === 0, "settle hides both");
assert(settle(m) === m, "settle is a no-op with nothing open");

// Play to the end.
let g = d;
for (let f = 0; f < 8; f += 1) {
  const [x, y] = at(f) as [number, number];
  g = flip(flip(g, x), y);
}
assert(isDone(g) && g.moves === 8, "perfect game takes one move per pair");
assert(!isDone(d), "fresh deal not done");

console.log("pairs engine selftest ok");
