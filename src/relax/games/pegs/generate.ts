/**
 * Pebblefall (#178): seeded peg boards. Small grammar of layouts combined
 * per board; rejected until every goal is reachable by a launch sweep.
 */
export const WORLD_W = 480;
export const WORLD_H = 640;
export const PEG_R = 8;
export const BALL_R = 6;
/** Minimum centre distance so a ball always fits between pegs. */
export const MIN_PEG_GAP = PEG_R * 2 + BALL_R * 2 + 4;

export type PowerKind =
  | "split"
  | "bloom"
  | "guide"
  | "heavy"
  | "wide"
  | "magnet"
  | "extra"
  | "drift";

export const POWER_KINDS: readonly PowerKind[] = [
  "split",
  "bloom",
  "guide",
  "heavy",
  "wide",
  "magnet",
  "extra",
  "drift",
];

export type PegSpec = {
  x: number;
  y: number;
  goal: boolean;
  power: PowerKind | null;
  /** Pegs sharing a pattern id clear together for a group bonus. */
  group: number;
};

export type Board = {
  seed: number;
  difficulty: number;
  pegs: PegSpec[];
  balls: number;
};

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: Rng, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length) % list.length]!;
}

function shuffle<T>(rng: Rng, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

function canPlace(pegs: PegSpec[], x: number, y: number): boolean {
  if (x < 28 || x > WORLD_W - 28 || y < 70 || y > WORLD_H - 90) return false;
  for (const p of pegs) {
    const dx = p.x - x;
    const dy = p.y - y;
    if (dx * dx + dy * dy < MIN_PEG_GAP * MIN_PEG_GAP) return false;
  }
  return true;
}

function tryAdd(
  pegs: PegSpec[],
  x: number,
  y: number,
  goal: boolean,
  power: PowerKind | null,
  group: number,
): boolean {
  if (!canPlace(pegs, x, y)) return false;
  pegs.push({ x, y, goal, power, group });
  return true;
}

type Pattern = (rng: Rng, pegs: PegSpec[], group: number) => void;

const lattice: Pattern = (rng, pegs, group) => {
  const cols = 5 + Math.floor(rng() * 3);
  const rows = 4 + Math.floor(rng() * 3);
  const gapX = 56 + rng() * 12;
  const gapY = 48 + rng() * 10;
  const left = (WORLD_W - (cols - 1) * gapX) / 2;
  const top = 100 + rng() * 40;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const ox = (r % 2) * (gapX * 0.5);
      tryAdd(pegs, left + c * gapX + ox, top + r * gapY, false, null, group);
    }
  }
};

const arc: Pattern = (rng, pegs, group) => {
  const cx = WORLD_W * (0.3 + rng() * 0.4);
  const cy = 160 + rng() * 200;
  const rad = 70 + rng() * 90;
  const n = 7 + Math.floor(rng() * 5);
  const a0 = Math.PI * (0.15 + rng() * 0.2);
  const a1 = Math.PI * (0.85 + rng() * 0.1);
  for (let i = 0; i < n; i += 1) {
    const a = a0 + ((a1 - a0) * i) / (n - 1);
    tryAdd(pegs, cx + Math.cos(a) * rad, cy + Math.sin(a) * rad * 0.55, false, null, group);
  }
};

const ring: Pattern = (rng, pegs, group) => {
  const cx = WORLD_W * (0.35 + rng() * 0.3);
  const cy = 180 + rng() * 220;
  const rad = 50 + rng() * 40;
  const n = 8 + Math.floor(rng() * 4);
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2 + rng() * 0.1;
    tryAdd(pegs, cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, false, null, group);
  }
};

const wave: Pattern = (rng, pegs, group) => {
  const rows = 3 + Math.floor(rng() * 2);
  const cols = 8 + Math.floor(rng() * 3);
  const amp = 18 + rng() * 22;
  const top = 110 + rng() * 80;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const t = c / (cols - 1);
      const x = 40 + t * (WORLD_W - 80);
      const y = top + r * 52 + Math.sin(t * Math.PI * 2 + r) * amp;
      tryAdd(pegs, x, y, false, null, group);
    }
  }
};

const spiral: Pattern = (rng, pegs, group) => {
  const cx = WORLD_W * 0.5;
  const cy = 220 + rng() * 120;
  const n = 14 + Math.floor(rng() * 8);
  for (let i = 0; i < n; i += 1) {
    const a = i * 0.55 + rng() * 0.05;
    const rad = 20 + i * 6.5;
    tryAdd(pegs, cx + Math.cos(a) * rad, cy + Math.sin(a) * rad * 0.85, false, null, group);
  }
};

const diagonal: Pattern = (rng, pegs, group) => {
  const rows = 6 + Math.floor(rng() * 3);
  const dir = rng() < 0.5 ? 1 : -1;
  for (let r = 0; r < rows; r += 1) {
    const n = 4 + Math.floor(rng() * 3);
    for (let c = 0; c < n; c += 1) {
      const x = WORLD_W * 0.5 + dir * (c - (n - 1) / 2) * 48 + r * dir * 8;
      const y = 100 + r * 55 + c * 6;
      tryAdd(pegs, x, y, false, null, group);
    }
  }
};

const PATTERNS: Pattern[] = [lattice, arc, ring, wave, spiral, diagonal];

/** Quick ball sim used only for reachability (not the play engine). */
function sweepHitsGoal(pegs: readonly PegSpec[], goalIndex: number): boolean {
  const g = pegs[goalIndex]!;
  const angles = 36;
  for (let i = 0; i < angles; i += 1) {
    const aim = -0.9 + (1.8 * i) / (angles - 1);
    let x = WORLD_W / 2;
    let y = 40;
    let vx = Math.sin(aim) * 280;
    let vy = Math.cos(aim) * 280;
    const hit = new Array(pegs.length).fill(false);
    for (let step = 0; step < 900; step += 1) {
      vy += 900 * (1 / 60);
      x += vx * (1 / 60);
      y += vy * (1 / 60);
      if (x < BALL_R) {
        x = BALL_R;
        vx = Math.abs(vx);
      }
      if (x > WORLD_W - BALL_R) {
        x = WORLD_W - BALL_R;
        vx = -Math.abs(vx);
      }
      if (y > WORLD_H + 20) break;
      for (let p = 0; p < pegs.length; p += 1) {
        if (hit[p]) continue;
        const peg = pegs[p]!;
        const dx = x - peg.x;
        const dy = y - peg.y;
        const min = PEG_R + BALL_R;
        if (dx * dx + dy * dy < min * min) {
          hit[p] = true;
          const dist = Math.hypot(dx, dy) || 1;
          const nx = dx / dist;
          const ny = dy / dist;
          const vn = vx * nx + vy * ny;
          if (vn < 0) {
            vx -= 2 * vn * nx;
            vy -= 2 * vn * ny;
          }
          x = peg.x + nx * (min + 0.5);
          y = peg.y + ny * (min + 0.5);
          if (p === goalIndex) return true;
        }
      }
      // Soft proximity count as reach if we pass close to the goal.
      const gdx = x - g.x;
      const gdy = y - g.y;
      if (gdx * gdx + gdy * gdy < (PEG_R + BALL_R + 2) ** 2) return true;
    }
  }
  return false;
}

export function boardSolvable(pegs: readonly PegSpec[]): boolean {
  for (let i = 0; i < pegs.length; i += 1) {
    if (!pegs[i]!.goal) continue;
    if (!sweepHitsGoal(pegs, i)) return false;
  }
  return pegs.some((p) => p.goal);
}

function markGoalsAndPowers(rng: Rng, pegs: PegSpec[], difficulty: number): void {
  const goalCount = Math.min(pegs.length, 3 + Math.floor(difficulty * 0.6) + Math.floor(rng() * 2));
  const idxs = shuffle(
    rng,
    pegs.map((_, i) => i),
  );
  for (let i = 0; i < goalCount && i < idxs.length; i += 1) {
    pegs[idxs[i]!]!.goal = true;
  }
  const powerCount = Math.min(2 + Math.floor(difficulty / 3), 5);
  let placed = 0;
  for (const i of idxs) {
    if (placed >= powerCount) break;
    const peg = pegs[i]!;
    if (peg.goal) continue;
    peg.power = pick(rng, POWER_KINDS);
    placed += 1;
  }
}

/**
 * Build a board for `seed` at `difficulty` (1+). Retries until solvable or
 * falls back to a dense lattice with lower goals.
 */
export function generate(seed: number, difficulty: number): Board {
  const diff = Math.max(1, Math.min(20, Math.floor(difficulty)));
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const rng = mulberry32((seed + attempt * 9973) >>> 0);
    const pegs: PegSpec[] = [];
    const nPatterns = 2 + (rng() < 0.45 ? 1 : 0);
    const chosen = shuffle(rng, [...PATTERNS]).slice(0, nPatterns);
    chosen.forEach((pat, gi) => pat(rng, pegs, gi));
    if (pegs.length < 12 || pegs.length > 90) continue;
    markGoalsAndPowers(rng, pegs, diff);
    if (!boardSolvable(pegs)) continue;
    const balls = Math.max(3, 8 - Math.floor(diff / 3));
    return { seed, difficulty: diff, pegs, balls };
  }
  // Guaranteed fallback: staggered lattice, three mid goals.
  const pegs: PegSpec[] = [];
  for (let r = 0; r < 6; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      const x = 60 + c * 60 + (r % 2) * 30;
      const y = 120 + r * 55;
      pegs.push({
        x,
        y,
        goal: r === 2 && (c === 2 || c === 3 || c === 4),
        power: null,
        group: 0,
      });
    }
  }
  pegs[10]!.power = "extra";
  pegs[20]!.power = "bloom";
  return { seed, difficulty: diff, pegs, balls: Math.max(3, 8 - Math.floor(diff / 3)) };
}
