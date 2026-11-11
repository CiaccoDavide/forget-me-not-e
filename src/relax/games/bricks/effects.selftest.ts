/**
 * Run: npx --yes vite-node src/relax/games/bricks/effects.selftest.ts
 *
 * Inkbreak (#151): cosmetic effects settle back to idle and stay bounded.
 */
import { RING_SECONDS, createFx, fxConsume, fxIdle, fxStep, fxTrail } from "./effects";
import type { GameEvent } from "./physics";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
let seed = 3;
const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);

const fx = createFx();
assert(fxIdle(fx), "starts idle");

fxConsume(fx, [{ type: "brickBroken", x: 100, y: 100, kind: "normal", combo: 1 }], rand);
assert(fx.particles.length > 0 && fx.shake === 0, "a broken brick sprays particles without shaking");
assert(fx.particles.every((p) => p.kind === "normal"), "particles remember the brick kind");

fxConsume(fx, [{ type: "explosion", x: 100, y: 100 }], rand);
assert(fx.shake > 0, "explosions shake the field");
const many: GameEvent[] = Array.from({ length: 200 }, () => ({ type: "explosion", x: 1, y: 1 }));
fxConsume(fx, many, rand);
assert(fx.particles.length <= 220 && fx.shake <= 7, "particles and shake are capped");

fxConsume(fx, [{ type: "levelCleared" }, { type: "lifeLost" }], rand);
assert(fx.ring === 0 && fx.dim === 1, "clear ring and dimming start");
fxStep(fx, RING_SECONDS / 2);
assert(fx.ring > 0 && fx.dim < 1, "they progress");

for (let i = 0; i < 240; i += 1) fxStep(fx, 1 / 60);
assert(fxIdle(fx), "everything settles within a few seconds");

// Trails: bounded, longer when faster, cleared while the ball is held.
const slow = { x: 0, y: 0, vx: 150, vy: 0 };
const fast = { x: 0, y: 0, vx: 600, vy: 0 };
let a: number[] = [];
let b: number[] = [];
for (let i = 0; i < 60; i += 1) {
  slow.x += 1;
  fast.x += 4;
  a = fxTrail(fx, slow);
  b = fxTrail(fx, fast);
}
assert(a.length < b.length && b.length <= 24, "trail length follows speed and is bounded");
assert(fxTrail(fx, { ...fast, stuck: 0 }).length === 0, "a held ball has no trail");

console.log("bricks effects selftest ok");
