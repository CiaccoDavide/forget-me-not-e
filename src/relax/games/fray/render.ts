/**
 * Inkfray (#181): draws a room and the effects on top of it. Every enemy
 * kind and every status has its own shape, so nothing depends on colour
 * alone; colours come from the theme tokens.
 */
import { sprayParticles, stepParticles, type Particle } from "../../particles";
import { HERO_R, WALL, WORLD_H, WORLD_W } from "./arena";
import type { Enemy, Ev, World } from "./engine";

export type Palette = Record<"bg" | "panel" | "line" | "text" | "muted" | "accent" | "ok" | "warn" | "danger", string>;

export function readPalette(el: Element): Palette {
  const cs = getComputedStyle(el);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    bg: v("--bg", "#0c0e12"),
    panel: v("--panel-solid", "#1a1d24"),
    line: v("--line-strong", "#444"),
    text: v("--text", "#eee"),
    muted: v("--muted", "#888"),
    accent: v("--accent", "#8eb4d8"),
    ok: v("--ok", "#7faf96"),
    warn: v("--warn", "#d4b06a"),
    danger: v("--danger", "#c97a7a"),
  };
}

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

// ---- effects: short-lived things fed by the engine's events

type Ring = { x: number; y: number; r: number; start: number; foe: boolean };
type Bolt = { pts: number[]; start: number };
type Floater = { x: number; y: number; text: string; color: keyof Palette; start: number };
type Sweep = { x: number; y: number; a: number; arc: number; range: number; strong: boolean; start: number };
export type Effects = {
  rings: Ring[];
  bolts: Bolt[];
  floaters: Floater[];
  sweeps: Sweep[];
  particles: Particle<keyof Palette>[];
  shake: number;
  flash: number;
};
export const noEffects = (): Effects => ({ rings: [], bolts: [], floaters: [], sweeps: [], particles: [], shake: 0, flash: 0 });

export function feedEffects(fx: Effects, events: Ev[], now: number): void {
  for (const e of events) {
    switch (e.type) {
      case "hit":
        fx.floaters.push({ x: e.x, y: e.y - 6, text: e.crit ? `${e.dmg}!` : String(e.dmg), color: e.crit ? "warn" : "text", start: now });
        break;
      case "kill":
        sprayParticles(fx.particles, { x: e.x, y: e.y, count: e.boss ? 40 : 8, speed: e.boss ? 220 : 130, kind: e.boss ? "warn" : "danger", cap: 200 });
        if (e.boss) fx.shake = 8;
        break;
      case "hurt":
        fx.floaters.push({ x: e.x, y: e.y - 14, text: `−${e.n}`, color: "danger", start: now });
        fx.flash = 1;
        fx.shake = Math.min(8, fx.shake + 4);
        break;
      case "blast":
        fx.rings.push({ x: e.x, y: e.y, r: e.r, start: now, foe: e.foe });
        fx.shake = Math.min(6, fx.shake + 1.2);
        break;
      case "bolt":
        fx.bolts.push({ pts: e.pts, start: now });
        break;
      case "swing":
        fx.sweeps.push({ x: e.x, y: e.y, a: e.a, arc: e.arc, range: e.range, strong: e.charged, start: now });
        break;
      case "dash":
        sprayParticles(fx.particles, { x: e.x, y: e.y, count: 6, speed: 60, kind: "accent", lift: 0, cap: 200 });
        break;
      case "revive":
        fx.rings.push({ x: WORLD_W / 2, y: WORLD_H / 2, r: WORLD_W / 2, start: now, foe: false });
        break;
      default:
        break;
    }
  }
  const trim = <T>(list: T[], max: number): void => {
    if (list.length > max) list.splice(0, list.length - max);
  };
  trim(fx.rings, 24);
  trim(fx.bolts, 16);
  trim(fx.floaters, 40);
  trim(fx.sweeps, 8);
}

export function stepEffects(fx: Effects, dt: number): void {
  fx.particles = stepParticles(fx.particles, dt, 0);
  fx.shake = fx.shake < 0.05 ? 0 : fx.shake * Math.exp(-dt * 14);
  fx.flash = Math.max(0, fx.flash - dt * 3);
}

// ---- the room

function poly(ctx: Ctx, x: number, y: number, pts: number[], rot: number): void {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) {
    const px = x + pts[i]! * c - pts[i + 1]! * s;
    const py = y + pts[i]! * s + pts[i + 1]! * c;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function star(ctx: Ctx, x: number, y: number, n: number, outer: number, inner: number, rot: number): void {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i += 1) {
    const a = rot + (i / (n * 2)) * TAU;
    const r = i % 2 === 0 ? outer : inner;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}

function drawEnemy(ctx: Ctx, e: Enemy, w: World, pal: Palette): void {
  const { x, y, r } = e;
  const face = Math.atan2(w.hero.y - y, w.hero.x - x);
  const lit = e.flash > 0;
  const fill = (color: keyof Palette): void => {
    ctx.fillStyle = lit ? pal.text : pal[color];
    ctx.fill();
  };
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = pal.bg;
  switch (e.kind) {
    case "blot":
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      fill("danger");
      ctx.fillStyle = pal.bg;
      for (const side of [-0.5, 0.5]) {
        ctx.beginPath();
        ctx.arc(x + Math.cos(face + side) * r * 0.5, y + Math.sin(face + side) * r * 0.5, 1.8, 0, TAU);
        ctx.fill();
      }
      break;
    case "mite":
      poly(ctx, x, y, [r + 2, 0, -r, -r * 0.8, -r, r * 0.8], face);
      fill("danger");
      break;
    case "spitter":
      poly(ctx, x, y, [r + 2, 0, 0, -r, -r - 2, 0, 0, r], face);
      fill("warn");
      ctx.fillStyle = pal.bg;
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, TAU);
      ctx.fill();
      break;
    case "charger": {
      const dir = e.state === 0 ? face : Math.atan2(e.dy, e.dx);
      if (e.state === 1) {
        // The line it is about to run down.
        ctx.strokeStyle = pal.danger;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + e.dx * 170, y + e.dy * 170);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = pal.bg;
      }
      poly(ctx, x, y, [r + 4, 0, -r, -r, -r * 0.3, 0, -r, r], dir);
      fill("text");
      break;
    }
    case "bomber":
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      fill("warn");
      ctx.beginPath();
      ctx.moveTo(x - 4, y - 4);
      ctx.lineTo(x + 4, y + 4);
      ctx.moveTo(x + 4, y - 4);
      ctx.lineTo(x - 4, y + 4);
      ctx.stroke();
      if (e.state === 1) {
        ctx.strokeStyle = pal.danger;
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.arc(x, y, 68, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      break;
    case "bloom":
      star(ctx, x, y, 6, r + 2, r * 0.55, w.time * 0.8 + e.id);
      fill("ok");
      break;
    case "bulwark":
      ctx.beginPath();
      ctx.rect(x - r, y - r, r * 2, r * 2);
      fill("muted");
      ctx.strokeRect(x - r + 4, y - r + 4, r * 2 - 8, r * 2 - 8);
      break;
    case "boss":
      if (e.state === 2) {
        ctx.strokeStyle = pal.danger;
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + e.dx * 230, y + e.dy * 230);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = pal.bg;
      }
      star(ctx, x, y, 8, r + 4, r - 3, w.time * 0.5);
      fill("danger");
      ctx.beginPath();
      ctx.arc(x, y, r * 0.45, 0, TAU);
      ctx.fillStyle = pal.bg;
      ctx.fill();
      if (e.enraged) {
        ctx.strokeStyle = pal.warn;
        ctx.beginPath();
        ctx.arc(x, y, r + 8, 0, TAU);
        ctx.stroke();
      }
      break;
  }

  // Statuses, each with its own mark, in a row above the enemy.
  const marks: ("burn" | "chill" | "shock" | "mark")[] = [];
  if (e.burn > 0) marks.push("burn");
  if (e.chill > 0) marks.push("chill");
  if (e.shock > 0) marks.push("shock");
  for (let i = 0; i < e.marks; i += 1) marks.push("mark");
  let mx = x - ((marks.length - 1) * 7) / 2;
  const my = y - r - 8;
  ctx.lineWidth = 1.5;
  for (const m of marks) {
    ctx.beginPath();
    if (m === "burn") {
      ctx.moveTo(mx - 3, my + 3);
      ctx.lineTo(mx, my - 4);
      ctx.lineTo(mx + 3, my + 3);
      ctx.closePath();
      ctx.fillStyle = pal.warn;
      ctx.fill();
    } else if (m === "chill") {
      for (let k = 0; k < 3; k += 1) {
        const a = (k / 3) * Math.PI;
        ctx.moveTo(mx - Math.cos(a) * 3.5, my - Math.sin(a) * 3.5);
        ctx.lineTo(mx + Math.cos(a) * 3.5, my + Math.sin(a) * 3.5);
      }
      ctx.strokeStyle = pal.accent;
      ctx.stroke();
    } else if (m === "shock") {
      ctx.moveTo(mx + 2, my - 4);
      ctx.lineTo(mx - 2, my);
      ctx.lineTo(mx + 2, my);
      ctx.lineTo(mx - 2, my + 4);
      ctx.strokeStyle = pal.text;
      ctx.stroke();
    } else {
      ctx.arc(mx, my, 2, 0, TAU);
      ctx.fillStyle = pal.text;
      ctx.fill();
    }
    mx += 7;
  }

  if (e.kind !== "boss" && e.hp < e.maxHp) {
    ctx.fillStyle = pal.line;
    ctx.fillRect(x - r, y + r + 3, r * 2, 2.5);
    ctx.fillStyle = pal.danger;
    ctx.fillRect(x - r, y + r + 3, r * 2 * Math.max(0, e.hp / e.maxHp), 2.5);
  }
}

export type DrawOptions = { bossName: string; fx: Effects; now: number; still: boolean };

export function draw(ctx: Ctx, w: World, pal: Palette, scale: number, o: DrawOptions): void {
  const { fx, now, still } = o;
  const shake = still ? 0 : fx.shake;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  if (shake > 0) ctx.translate(Math.sin(now / 17) * shake, Math.cos(now / 13) * shake);

  // Floor: a faint dotted page, and the wall.
  ctx.fillStyle = pal.line;
  for (let gx = 40; gx < WORLD_W; gx += 40) for (let gy = 40; gy < WORLD_H; gy += 40) ctx.fillRect(gx - 0.5, gy - 0.5, 1, 1);
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 2;
  ctx.strokeRect(WALL / 2, WALL / 2, WORLD_W - WALL, WORLD_H - WALL);

  for (const z of w.zones) {
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = Math.min(1, z.life);
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let k = 0; k < 3; k += 1) {
      const a = (still ? 0 : -w.time * 3) + (k / 3) * TAU;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r * (0.3 + k * 0.2), a, a + 1.6);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  for (const p of w.pillars) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, TAU);
    ctx.fillStyle = pal.panel;
    ctx.fill();
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * 0.5, 0, TAU);
    ctx.stroke();
  }

  ctx.fillStyle = pal.warn;
  for (const p of w.pickups) {
    poly(ctx, p.x, p.y, [0, -4, 3, 0, 0, 4, -3, 0], 0);
    ctx.fill();
  }

  for (const e of w.enemies) {
    if (e.hp <= 0) continue;
    if (e.spawn > 0) {
      // Where something is about to appear.
      ctx.strokeStyle = pal.danger;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 2, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(e.x - 3, e.y);
      ctx.lineTo(e.x + 3, e.y);
      ctx.moveTo(e.x, e.y - 3);
      ctx.lineTo(e.x, e.y + 3);
      ctx.stroke();
    } else drawEnemy(ctx, e, w, pal);
  }

  for (const s of w.shots) {
    if (s.foe) {
      // Enemy bullets are hollow rings; the hero's are solid strokes.
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fillStyle = pal.danger;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * 0.45, 0, TAU);
      ctx.fillStyle = pal.bg;
      ctx.fill();
    } else if (s.kind === "ember") {
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fillStyle = pal.warn;
      ctx.fill();
      ctx.strokeStyle = pal.text;
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      const v = Math.hypot(s.vx, s.vy) || 1;
      const len = s.kind === "shard" ? 5 : 9;
      ctx.strokeStyle = s.chill || s.kind === "shard" ? pal.text : pal.accent;
      ctx.lineWidth = s.kind === "shard" ? 2 : 2.5;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - (s.vx / v) * len, s.y - (s.vy / v) * len);
      ctx.stroke();
    }
  }

  // The hero: a dot of ink with a nib pointing where it aims.
  const hero = w.hero;
  const a = Math.atan2(hero.ay, hero.ax);
  const orbit = w.build.boons.orbit ?? 0;
  for (let k = 0; k < orbit; k += 1) {
    const oa = w.orbitA + (k / orbit) * TAU;
    poly(ctx, hero.x + Math.cos(oa) * 44, hero.y + Math.sin(oa) * 44, [7, 0, 0, -3, -7, 0, 0, 3], oa + Math.PI / 2);
    ctx.fillStyle = pal.text;
    ctx.fill();
  }
  ctx.globalAlpha = hero.safe > 0 && !still && Math.floor(now / 70) % 2 === 0 ? 0.45 : 1;
  ctx.beginPath();
  ctx.arc(hero.x, hero.y, HERO_R, 0, TAU);
  ctx.fillStyle = pal.accent;
  ctx.fill();
  ctx.strokeStyle = pal.text;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  poly(ctx, hero.x + Math.cos(a) * (HERO_R + 2), hero.y + Math.sin(a) * (HERO_R + 2), [7, 0, 0, -3, 0, 3], a);
  ctx.fillStyle = pal.text;
  ctx.fill();
  if (hero.charged) {
    ctx.strokeStyle = pal.warn;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(hero.x, hero.y, HERO_R + 5, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.globalAlpha = 1;

  // ---- effects on top
  ctx.lineJoin = "round";
  for (const sw of fx.sweeps) {
    const k = (now - sw.start) / 140;
    if (k >= 1) continue;
    ctx.globalAlpha = (1 - k) * 0.55;
    ctx.fillStyle = sw.strong ? pal.warn : pal.text;
    ctx.beginPath();
    ctx.moveTo(sw.x, sw.y);
    ctx.arc(sw.x, sw.y, sw.range, sw.a - sw.arc / 2, sw.a + sw.arc / 2);
    ctx.closePath();
    ctx.fill();
  }
  for (const bolt of fx.bolts) {
    const k = (now - bolt.start) / 220;
    if (k >= 1) continue;
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < bolt.pts.length; i += 2) {
      const x = bolt.pts[i]!;
      const y = bolt.pts[i + 1]!;
      if (i === 0) ctx.moveTo(x, y);
      else {
        // A fixed kink per segment: jagged without flickering.
        ctx.lineTo((bolt.pts[i - 2]! + x) / 2 + ((i * 13) % 11) - 5, (bolt.pts[i - 1]! + y) / 2 + ((i * 5) % 9) - 4);
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }
  for (const ring of fx.rings) {
    const k = (now - ring.start) / 300;
    if (k >= 1) continue;
    ctx.globalAlpha = (1 - k) * 0.8;
    ctx.strokeStyle = ring.foe ? pal.danger : pal.warn;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.r * (still ? 1 : 0.35 + 0.65 * k), 0, TAU);
    ctx.stroke();
  }
  if (!still) {
    for (const p of fx.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = pal[p.kind];
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
  }
  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const f of fx.floaters) {
    const k = (now - f.start) / 600;
    if (k >= 1) continue;
    ctx.globalAlpha = 1 - k * k;
    ctx.fillStyle = pal[f.color];
    ctx.fillText(f.text, f.x, f.y - (still ? 0 : k * 14));
  }
  ctx.globalAlpha = 1;

  const boss = w.enemies.find((e) => e.kind === "boss" && e.hp > 0);
  if (boss) {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const bw = 260;
    const bx = (WORLD_W - bw) / 2;
    ctx.fillStyle = pal.text;
    ctx.font = "bold 12px sans-serif";
    ctx.fillText(o.bossName, WORLD_W / 2, 18);
    ctx.fillStyle = pal.line;
    ctx.fillRect(bx, 28, bw, 5);
    ctx.fillStyle = pal.danger;
    ctx.fillRect(bx, 28, bw * Math.max(0, boss.hp / boss.maxHp), 5);
    // The notch where it turns angry.
    ctx.fillStyle = pal.text;
    ctx.fillRect(bx + bw / 2 - 0.5, 26, 1, 9);
  }
  if (fx.flash > 0 && !still) {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.globalAlpha = fx.flash * 0.18;
    ctx.fillStyle = pal.danger;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    ctx.globalAlpha = 1;
  }
}
