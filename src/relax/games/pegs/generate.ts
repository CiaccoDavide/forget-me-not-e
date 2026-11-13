/**
 * Inkfall (#178): boards from a seed. A board is three pleasant
 * arrangements (arcs, rings, lattices, waves, spirals, slanted rows), most
 * of them mirrored left to right, thinned so a ball always fits between two
 * pegs. Later boards add a turning ring or a sliding row, and bumpers.
 *
 * Goal pegs are chosen only among pegs that a sweep of launch angles really
 * hits, so every board can be finished.
 */
import { BALL_R, BUMPER_R, MAX_AIM, PEG_R, POWER_IDS, WORLD_W, createWorld, simulateShot, type Board, type Motion, type PegSpec, type PowerId } from "./engine";

/** Centres of two pegs are at least this far apart: a ball passes between them. */
export const MIN_GAP = 2 * PEG_R + 2 * BALL_R + 4;
const BUMPER_GAP = BUMPER_R + PEG_R + 2 * BALL_R + 4;
export const FIELD = { left: 30, right: WORLD_W - 30, top: 112, bottom: 552 } as const;
export const MIN_PEGS = 60;
export const MAX_PEGS = 135;
/** Launch angles tried when checking what can be reached. */
export const SWEEP = 41;

type Rng = { rng: number };
function rand(o: Rng): number {
  o.rng = (o.rng + 0x6d2b79f5) >>> 0;
  let t = o.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (o: Rng, lo: number, hi: number): number => lo + rand(o) * (hi - lo);

type Pt = { x: number; y: number };
const CX = WORLD_W / 2;

/** The arrangements. Each returns points; `band` is the vertical middle of where it goes. */
const PATTERNS = {
  arc(o: Rng, band: number): Pt[] {
    const r = between(o, 110, 190);
    const up = rand(o) < 0.5;
    const span = between(o, 0.95, 1.25);
    const out: Pt[] = [];
    // Two arcs, one inside the other.
    for (const rr of [r, r - 36]) {
      const n = Math.max(3, Math.floor((2 * span * rr) / (MIN_GAP + 3)));
      for (let i = 0; i <= n; i += 1) {
        const a = -span + (2 * span * i) / n;
        out.push({ x: CX + Math.sin(a) * rr, y: band + (up ? -1 : 1) * (Math.cos(a) * rr - r * 0.7) });
      }
    }
    return out;
  },
  ring(o: Rng, band: number): Pt[] {
    const r = between(o, 52, 84);
    const n = Math.floor((2 * Math.PI * r) / (MIN_GAP + 4));
    const off = rand(o) * 6;
    const cx = rand(o) < 0.5 ? CX : CX - between(o, 90, 120);
    const one: Pt[] = [];
    for (const rr of cx === CX ? [r, r - 34] : [r]) {
      const m = rr === r ? n : Math.floor((2 * Math.PI * rr) / (MIN_GAP + 4));
      for (let i = 0; i < m; i += 1) one.push({ x: cx + Math.cos(off + (i / m) * Math.PI * 2) * rr, y: band + Math.sin(off + (i / m) * Math.PI * 2) * rr });
    }
    // An off-centre ring gets a twin on the other side.
    return cx === CX ? one : [...one, ...one.map((p) => ({ x: WORLD_W - p.x, y: p.y }))];
  },
  lattice(o: Rng, band: number): Pt[] {
    const dx = between(o, 38, 50);
    const dy = between(o, 31, 37);
    const rows = Math.round(between(o, 3.5, 4.5));
    const out: Pt[] = [];
    for (let r = 0; r < rows; r += 1) {
      const shift = r % 2 === 0 ? 0 : dx / 2;
      for (let x = CX + shift; x < FIELD.right; x += dx) {
        out.push({ x, y: band + (r - (rows - 1) / 2) * dy });
        if (x !== CX) out.push({ x: WORLD_W - x, y: band + (r - (rows - 1) / 2) * dy });
      }
    }
    return out;
  },
  wave(o: Rng, band: number): Pt[] {
    const amp = between(o, 22, 44);
    const waves = between(o, 1, 2.5);
    const lines = rand(o) < 0.5 ? 2 : 3;
    const out: Pt[] = [];
    for (let l = 0; l < lines; l += 1) {
      for (let x = FIELD.left + 6; x <= FIELD.right - 6; x += MIN_GAP + 4) {
        out.push({ x, y: band + (l - (lines - 1) / 2) * 42 + Math.cos(((x - CX) / (FIELD.right - FIELD.left)) * Math.PI * 2 * waves) * amp });
      }
    }
    return out;
  },
  spiral(o: Rng, band: number): Pt[] {
    const turns = between(o, 1.7, 2.3);
    const dir = rand(o) < 0.5 ? 1 : -1;
    const out: Pt[] = [];
    // Even steps along the curve, so pegs do not crowd at the centre.
    let a = 1.2;
    while (a < turns * Math.PI * 2) {
      const r = 14 + a * 10.5;
      out.push({ x: CX + Math.cos(a * dir) * r, y: band + Math.sin(a * dir) * r * 0.8 });
      a += (MIN_GAP + 3) / r;
    }
    return out;
  },
  rows(o: Rng, band: number): Pt[] {
    const slope = between(o, 0.22, 0.42) * (rand(o) < 0.5 ? 1 : -1);
    const n = Math.round(between(o, 3, 4));
    const out: Pt[] = [];
    for (let r = 0; r < n; r += 1) {
      for (let x = CX + 20; x < FIELD.right - 4; x += MIN_GAP + 5) {
        const y = band + (r - (n - 1) / 2) * 38 + (x - CX) * slope;
        out.push({ x, y }, { x: WORLD_W - x, y });
      }
    }
    return out;
  },
} satisfies Record<string, (o: Rng, band: number) => Pt[]>;
type PatternId = keyof typeof PATTERNS;
const PATTERN_IDS = Object.keys(PATTERNS) as PatternId[];

type Draft = { x: number; y: number; group: number; motion: Motion | null; bumper: boolean };

const inField = (p: Pt, pad = 0): boolean => p.x >= FIELD.left + pad && p.x <= FIELD.right - pad && p.y >= FIELD.top + pad && p.y <= FIELD.bottom - pad;

/** Keep-out zones swept by moving pegs. */
type Zone = { test: (p: Pt, gap: number) => boolean };

function build(o: Rng, difficulty: number): Draft[] {
  const out: Draft[] = [];
  const zones: Zone[] = [];
  const free = (p: Pt, gap: number): boolean =>
    !zones.some((z) => z.test(p, gap)) && !out.some((q) => !q.motion && Math.hypot(q.x - p.x, q.y - p.y) < (q.bumper ? Math.max(gap, BUMPER_GAP) : gap));
  let group = 0;

  // Moving parts first: they reserve the space they sweep.
  if (difficulty >= 3 && rand(o) < Math.min(0.85, 0.35 + difficulty * 0.07)) {
    if (rand(o) < 0.5) {
      const cy = between(o, 250, 430);
      const rad = between(o, 54, 76);
      const n = Math.floor((2 * Math.PI * rad) / (MIN_GAP + 8));
      const speed = between(o, 0.25, 0.45) * (rand(o) < 0.5 ? 1 : -1);
      for (let i = 0; i < n; i += 1) {
        out.push({ x: CX, y: cy, group, bumper: false, motion: { type: "orbit", cx: CX, cy, rad, speed, phase: (i / n) * Math.PI * 2 } });
      }
      zones.push({ test: (p, gap) => Math.abs(Math.hypot(p.x - CX, p.y - cy) - rad) < gap });
    } else {
      const y = between(o, 230, 470);
      const range = 34;
      const speed = between(o, 0.5, 0.8);
      for (let x = FIELD.left + range + 8; x <= FIELD.right - range - 8; x += MIN_GAP + 26) {
        out.push({ x, y, group, bumper: false, motion: { type: "slide", range, speed, phase: 0 } });
      }
      zones.push({ test: (p, gap) => Math.abs(p.y - y) < gap });
    }
    group += 1;
  }

  if (difficulty >= 4 && rand(o) < 0.6) {
    const x = between(o, 70, 170);
    const y = between(o, 220, 480);
    for (const p of [{ x, y }, { x: WORLD_W - x, y }]) if (free(p, BUMPER_GAP)) out.push({ ...p, group: -1, bumper: true, motion: null });
  }

  // Three arrangements, one per band, top to bottom.
  const count = 3;
  const kinds = [...PATTERN_IDS];
  for (let i = 0; i < count; i += 1) {
    const kind = kinds.splice(Math.floor(rand(o) * kinds.length), 1)[0]!;
    const band = FIELD.top + ((i + 0.5) / count) * (FIELD.bottom - FIELD.top) + between(o, -12, 12);
    let added = 0;
    for (const p of PATTERNS[kind](o, band)) {
      if (!inField(p) || !free(p, MIN_GAP)) continue;
      out.push({ ...p, group, bumper: false, motion: null });
      added += 1;
    }
    if (added > 0) group += 1;
  }

  // Thin boards get a loose scatter in the gaps, mirrored.
  let tries = 0;
  while (out.filter((p) => !p.bumper).length < MIN_PEGS + 6 && tries < 400) {
    tries += 1;
    const p = { x: between(o, FIELD.left, CX), y: between(o, FIELD.top, FIELD.bottom) };
    const twin = { x: WORLD_W - p.x, y: p.y };
    // Both or neither, so the board stays mirrored.
    if (p.x > CX - (MIN_GAP + 8) / 2 || !free(p, MIN_GAP + 8) || !free(twin, MIN_GAP + 8)) continue;
    out.push({ ...p, group, bumper: false, motion: null }, { ...twin, group, bumper: false, motion: null });
  }
  return out;
}

/** Which pegs a sweep of launch angles lights, by id. */
export function reachable(board: Board): Set<number> {
  const world = createWorld({ ...board, balls: 1 });
  // A draft has no goal pegs yet, which reads as a finished board; aim anyway.
  world.phase = "aim";
  const hit = new Set<number>();
  const start = new Set(world.pegs.map((p) => p.id));
  for (let i = 0; i < SWEEP; i += 1) {
    const angle = -MAX_AIM + (2 * MAX_AIM * i) / (SWEEP - 1);
    const after = simulateShot(world, angle);
    // Whatever the shot lit has been cleared from the copy.
    const left = new Set(after.pegs.map((p) => p.id));
    for (const id of start) if (!left.has(id)) hit.add(id);
  }
  return hit;
}

export const goalCount = (difficulty: number): number => Math.min(22, 7 + 2 * difficulty);
export const ballCount = (difficulty: number): number => Math.max(6, 11 - Math.floor(difficulty / 2));

function attempt(seed: number, difficulty: number): Board | null {
  const o: Rng = { rng: seed >>> 0 };
  const draft = build(o, difficulty);
  const pegCount = draft.filter((p) => !p.bumper).length;
  if (pegCount < MIN_PEGS || pegCount > MAX_PEGS) return null;
  const pegs: PegSpec[] = draft.map((p, id) => ({ id, x: p.x, y: p.y, kind: p.bumper ? "bumper" : "peg", power: null, group: p.group, motion: p.motion }));
  const board: Board = { seed, difficulty, pegs, balls: ballCount(difficulty) };
  // Power-ups first: they change where balls go, and so what can be reached.
  const powers: PowerId[] = [...POWER_IDS];
  const plain = pegs.filter((p) => p.kind === "peg");
  for (let i = 0; i < 4; i += 1) {
    const peg = plain.splice(Math.floor(rand(o) * plain.length), 1)[0]!;
    peg.kind = "power";
    peg.power = powers.splice(Math.floor(rand(o) * powers.length), 1)[0]!;
  }
  const hit = reachable(board);
  const can = plain.filter((p) => hit.has(p.id));
  const goals = goalCount(difficulty);
  if (can.length < goals + 4) return null;
  for (let i = 0; i < goals; i += 1) can.splice(Math.floor(rand(o) * can.length), 1)[0]!.kind = "goal";
  // Goal pegs pull a magnetised ball: with a magnet about, the finished board is checked once more.
  if (pegs.some((p) => p.power === "magnet")) {
    const sure = reachable(board);
    if (pegs.some((p) => p.kind === "goal" && !sure.has(p.id))) return null;
  }
  return board;
}

/** A board for a seed and a difficulty (1 = gentle). The same inputs always give the same board. */
export function generate(seed: number, difficulty: number): Board {
  const level = Math.max(1, Math.floor(difficulty));
  for (let k = 0; k < 40; k += 1) {
    const board = attempt((seed ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0, level);
    if (board) return { ...board, seed: seed >>> 0 };
  }
  throw new Error(`no board for seed ${seed}`);
}

/** The board of an endless run: the run's seed and how far in it is. */
export function runBoard(seed: number, index: number): Board {
  return generate((seed ^ Math.imul(index, 0x85ebca6b)) >>> 0, index);
}
