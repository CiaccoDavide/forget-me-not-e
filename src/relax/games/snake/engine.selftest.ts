/**
 * Run: npx --yes vite-node src/relax/games/snake/engine.selftest.ts
 * Snake (#134): growth, self-collision, walls, wrap and the input buffer.
 */
import { BONUS_EVERY, BONUS_POINTS, BONUS_TICKS, createSnake, enqueue, tick, type SnakeState } from "./engine";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const xy = (s: SnakeState, i: number) => [i % s.w, Math.floor(i / s.w)];

let s = createSnake(10, 10, false, 1);
assert(s.body.length === 3 && s.alive && !s.body.includes(s.food) && s.food >= 0, "start state");
const head0 = s.body[0]!;
s = { ...s, food: 0 };
s = tick(s);
assert(s.body[0] === head0 + 1 && s.body.length === 3, "moves right without growing");

// Growth.
s = { ...s, food: s.body[0]! + 1 };
s = tick(s);
assert(s.body.length === 4 && s.score === 1 && !s.body.includes(s.food), "eating grows and moves the food");

// Input buffer: two quick turns both register, one per tick; reversal ignored.
s = { ...s, food: 0 };
assert(enqueue(s, "left") === s, "cannot reverse");
assert(enqueue(s, "right") === s, "same heading ignored");
let q = enqueue(enqueue(s, "up"), "left");
assert(q.queue.join() === "up,left", "double turn buffered");
assert(enqueue(q, "down") === q, "buffer is capped");
assert(enqueue(enqueue(s, "up"), "down").queue.join() === "up", "cannot reverse a queued turn");
const before = xy(q, q.body[0]!);
q = tick(q);
assert(xy(q, q.body[0]!)[1] === before[1]! - 1 && q.dir === "up", "first buffered turn applied");
q = tick(q);
assert(xy(q, q.body[0]!)[0] === before[0]! - 1 && q.dir === "left", "second buffered turn applied next tick");

// Walls.
let w = createSnake(6, 6, false, 2);
w = { ...w, food: 0 };
for (let i = 0; i < 10 && w.alive; i += 1) w = tick(w);
assert(!w.alive, "hitting the wall ends the game");
assert(tick(w) === w, "no ticks after the end");

// Wrap.
let r = createSnake(6, 6, true, 2);
r = { ...r, food: 0 };
for (let i = 0; i < 20; i += 1) r = tick(r);
assert(r.alive && r.body.length === 3, "wrap-around keeps going");
assert(new Set(r.body.map((i) => Math.floor(i / 6))).size === 1, "still on its row");

// Self-collision: a long snake turning back into itself.
let c: SnakeState = {
  w: 8, h: 8, wrap: false, dir: "right", queue: [], food: 63, bonus: -1, bonusLeft: 0, eaten: 0, alive: true, score: 0, rng: 1,
  body: [20, 19, 18, 17, 16, 24, 32],
};
c = tick(enqueue(c, "down")); // 28
c = tick(enqueue(c, "left")); // 27
c = tick(enqueue(c, "up")); // 19 → body
assert(!c.alive, "running into the body ends the game");

// Chasing the tail is allowed: the tail cell is vacated on the same tick.
let t: SnakeState = {
  w: 4, h: 4, wrap: false, dir: "up", queue: [], food: 15, bonus: -1, bonusLeft: 0, eaten: 0, alive: true, score: 0, rng: 1,
  body: [4, 5, 1, 0],
};
t = tick(t); // head moves to 0, which the tail just left
assert(t.alive && t.body[0] === 0, "moving into the vacated tail cell is fine");

// Bonus food (#154): appears after every BONUS_EVERY-th regular food.
let b = createSnake(12, 12, true, 5);
assert(b.bonus === -1, "no bonus at the start");
for (let i = 0; i < BONUS_EVERY; i += 1) {
  assert(b.bonus === -1, "no bonus before the fifth food");
  const hx = b.body[0]! % b.w;
  const hy = Math.floor(b.body[0]! / b.w);
  b = { ...b, food: hy * b.w + ((hx + 1) % b.w) }; // put the food right ahead
  b = tick(b);
}
assert(b.eaten === BONUS_EVERY && b.bonus >= 0 && b.bonusLeft === BONUS_TICKS, "bonus appears with a full timer");
assert(b.bonus !== b.food && !b.body.includes(b.bonus), "bonus sits on a free cell");

// Eating it: more points, no growth, and it is gone.
const ahead = (st: SnakeState) => Math.floor(st.body[0]! / st.w) * st.w + ((st.body[0]! % st.w) + 1) % st.w;
let e: SnakeState = { ...b, food: 0, bonus: ahead(b) };
if (e.body.includes(0)) e = { ...e, food: e.w * e.h - 1 };
const len = e.body.length;
const scoreBefore = e.score;
e = tick(e);
assert(e.score === scoreBefore + BONUS_POINTS && e.body.length === len && e.bonus === -1, "bonus scores without growing");

// Ignoring it: it expires after BONUS_TICKS ticks.
let x: SnakeState = { ...b, food: -2, bonus: b.w * 0 + 0 === b.body[0] ? 1 : 0 };
// Keep the snake on its row (wrap on), away from the bonus cell in row 0.
if (Math.floor(x.body[0]! / x.w) === 0) x = { ...x, bonus: x.w * 5 };
for (let i = 0; i < BONUS_TICKS - 1; i += 1) x = tick(x);
assert(x.alive && x.bonus >= 0 && x.bonusLeft === 1, "bonus is still there one tick before it expires");
x = tick(x);
assert(x.bonus === -1, "bonus expires");

// Same seed, same game.
const play = (seedN: number) => {
  let st = createSnake(10, 10, true, seedN);
  for (let i = 0; i < 300; i += 1) st = tick(i % 7 === 0 ? enqueue(st, i % 14 === 0 ? "down" : "right") : st);
  return JSON.stringify(st);
};
assert(play(9) === play(9), "deterministic for a seed");

console.log("snake engine selftest ok");
