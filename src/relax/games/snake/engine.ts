/** Snake (#134): pure grid tick with an input buffer. */

export type Dir = "up" | "down" | "left" | "right";
export type SnakeState = {
  w: number;
  h: number;
  wrap: boolean;
  /** Cell indexes, head first. */
  body: number[];
  dir: Dir;
  /** Turns waiting to be applied, one per tick. */
  queue: Dir[];
  food: number;
  alive: boolean;
  score: number;
  rng: number;
};

const DELTA: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPPOSITE: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" };
const MAX_QUEUE = 2;

function rand(state: SnakeState): number {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function placeFood(state: SnakeState): number {
  const taken = new Set(state.body);
  const free: number[] = [];
  for (let i = 0; i < state.w * state.h; i += 1) if (!taken.has(i)) free.push(i);
  return free.length ? free[Math.floor(rand(state) * free.length)]! : -1;
}

export function createSnake(w: number, h: number, wrap: boolean, seed: number): SnakeState {
  const y = Math.floor(h / 2);
  const x = Math.floor(w / 2);
  const state: SnakeState = {
    w,
    h,
    wrap,
    body: [y * w + x, y * w + x - 1, y * w + x - 2],
    dir: "right",
    queue: [],
    food: -1,
    alive: true,
    score: 0,
    rng: seed >>> 0,
  };
  state.food = placeFood(state);
  return state;
}

/** Buffer a turn. Reversals and repeats of the last heading are ignored. */
export function enqueue(state: SnakeState, dir: Dir): SnakeState {
  const last = state.queue[state.queue.length - 1] ?? state.dir;
  if (dir === last || dir === OPPOSITE[last] || state.queue.length >= MAX_QUEUE) return state;
  return { ...state, queue: [...state.queue, dir] };
}

export function tick(prev: SnakeState): SnakeState {
  if (!prev.alive) return prev;
  const state: SnakeState = { ...prev, body: prev.body.slice(), queue: prev.queue.slice() };
  const turn = state.queue.shift();
  if (turn) state.dir = turn;
  const head = state.body[0]!;
  let x = (head % state.w) + DELTA[state.dir][0];
  let y = Math.floor(head / state.w) + DELTA[state.dir][1];
  if (state.wrap) {
    x = (x + state.w) % state.w;
    y = (y + state.h) % state.h;
  } else if (x < 0 || y < 0 || x >= state.w || y >= state.h) {
    return { ...state, alive: false };
  }
  const next = y * state.w + x;
  const eating = next === state.food;
  // The tail cell is vacated this tick unless the snake grows.
  const blockers = eating ? state.body : state.body.slice(0, -1);
  if (blockers.includes(next)) return { ...state, alive: false };
  state.body.unshift(next);
  if (eating) {
    state.score += 1;
    state.food = placeFood(state);
    if (state.food < 0) state.alive = false; // board full: nothing left to eat
  } else {
    state.body.pop();
  }
  return state;
}
