/**
 * Inkbreak (#151): cosmetic effects driven by the physics event list —
 * particles, screen shake, ball trails and the level-clear ring. Plain data
 * and functions (no DOM), so the bookkeeping is testable. Nothing here
 * feeds back into the simulation.
 */
import { sprayParticles, stepParticles, type Particle as BaseParticle } from "../../particles";
import type { Ball, BrickKind, GameEvent } from "./physics";

export type Particle = BaseParticle<BrickKind | "spark">;

export type Fx = {
  particles: Particle[];
  /** Shake amplitude in world units; decays quickly. */
  shake: number;
  /** Level-clear ring: seconds since it started, or -1. */
  ring: number;
  /** Game-over / life-lost dimming, 0..1. */
  dim: number;
  trails: WeakMap<Ball, number[]>;
};

const MAX_PARTICLES = 220;
export const RING_SECONDS = 0.9;
const GRAVITY = 520;

export function createFx(): Fx {
  return { particles: [], shake: 0, ring: -1, dim: 0, trails: new WeakMap() };
}

function spray(
  fx: Fx,
  x: number,
  y: number,
  count: number,
  speed: number,
  kind: Particle["kind"],
  rand: () => number,
): void {
  sprayParticles(fx.particles, { x, y, count, speed, kind, rand, cap: MAX_PARTICLES });
}

export function fxConsume(fx: Fx, events: readonly GameEvent[], rand: () => number = Math.random): void {
  for (const e of events) {
    switch (e.type) {
      case "brickBroken":
        spray(fx, e.x, e.y, 7, 150, e.kind, rand);
        break;
      case "brickHit":
        spray(fx, e.x, e.y, 3, 90, e.kind, rand);
        break;
      case "explosion":
        spray(fx, e.x, e.y, 16, 260, "spark", rand);
        fx.shake = Math.min(7, fx.shake + 4);
        break;
      case "levelCleared":
        fx.ring = 0;
        break;
      case "lifeLost":
        fx.dim = 1;
        break;
      default:
        break;
    }
  }
}

export function fxStep(fx: Fx, dt: number): void {
  fx.particles = stepParticles(fx.particles, dt, GRAVITY);
  fx.shake = fx.shake < 0.05 ? 0 : fx.shake * Math.exp(-dt * 14);
  if (fx.ring >= 0) {
    fx.ring += dt;
    if (fx.ring > RING_SECONDS) fx.ring = -1;
  }
  fx.dim = Math.max(0, fx.dim - dt * 1.6);
}

/** Remember where a ball has been; the trail gets longer with speed. */
export function fxTrail(fx: Fx, ball: Ball): number[] {
  let trail = fx.trails.get(ball);
  if (!trail) {
    trail = [];
    fx.trails.set(ball, trail);
  }
  if (ball.stuck != null) {
    trail.length = 0;
    return trail;
  }
  const keep = 2 * Math.max(3, Math.min(12, Math.round(Math.hypot(ball.vx, ball.vy) / 50)));
  trail.push(ball.x, ball.y);
  if (trail.length > keep) trail.splice(0, trail.length - keep);
  return trail;
}

export function fxIdle(fx: Fx): boolean {
  return fx.particles.length === 0 && fx.shake === 0 && fx.ring < 0 && fx.dim === 0;
}
