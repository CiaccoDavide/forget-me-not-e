/**
 * Small particle bookkeeping shared by the Relax games (#151, #154): plain
 * data, no DOM, so it can be tested and drawn by any canvas.
 */
export type Particle<K extends string = string> = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  kind: K;
};

export type SprayOptions<K extends string> = {
  x: number;
  y: number;
  count: number;
  speed: number;
  kind: K;
  /** Extra upward push as a fraction of `speed`. */
  lift?: number;
  /** Shortest and longest life in seconds. */
  life?: [number, number];
  /** Oldest particles are dropped beyond this many. */
  cap?: number;
  rand?: () => number;
};

export function sprayParticles<K extends string>(list: Particle<K>[], o: SprayOptions<K>): void {
  const rand = o.rand ?? Math.random;
  const [minLife, maxLife] = o.life ?? [0.35, 0.7];
  const cap = o.cap ?? 220;
  for (let i = 0; i < o.count; i += 1) {
    if (list.length >= cap) list.shift();
    const a = rand() * Math.PI * 2;
    const v = o.speed * (0.35 + rand() * 0.65);
    const max = minLife + rand() * (maxLife - minLife);
    list.push({
      x: o.x,
      y: o.y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - o.speed * (o.lift ?? 0.25),
      life: max,
      max,
      size: 1.5 + rand() * 2,
      kind: o.kind,
    });
  }
}

/** Age and move the particles; returns the ones still alive. */
export function stepParticles<K extends string>(list: Particle<K>[], dt: number, gravity: number): Particle<K>[] {
  if (list.length === 0) return list;
  for (const p of list) {
    p.life -= dt;
    p.vy += gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  return list.filter((p) => p.life > 0);
}
