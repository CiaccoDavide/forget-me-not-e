/**
 * Inkfall (#178): draws the board. Peg kinds differ by shape (round pegs,
 * diamond goal pegs, square power-ups each with its own glyph, ringed
 * bumpers), so nothing depends on colour alone; colours are theme tokens.
 */
import { cssRgb, type Rgb } from "../../fluid";
import { sprayParticles, stepParticles, type Particle } from "../../particles";
import {
  BALL_R,
  CATCH_Y,
  LAUNCH_X,
  LAUNCH_Y,
  WORLD_H,
  WORLD_W,
  catcherWidth,
  catcherX,
  type Ev,
  type PegKind,
  type PowerId,
  type World,
} from "./engine";

type Key = "bg" | "panel" | "line" | "text" | "muted" | "accent" | "ok" | "warn" | "danger";
export type Palette = Record<Key, string> & { rgb: Record<Key, Rgb> };

export function readPalette(el: Element): Palette {
  const cs = getComputedStyle(el);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  const colors: Record<Key, string> = {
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
  const probe = document.createElement("canvas");
  probe.width = probe.height = 1;
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  const rgb = {} as Record<Key, Rgb>;
  for (const key of Object.keys(colors) as Key[]) rgb[key] = cssRgb(ctx, colors[key], colors.bg, [0.8, 0.8, 0.8]);
  return { ...colors, rgb };
}

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

// ---- effects fed by the engine's events

type Ring = { x: number; y: number; r: number; start: number; color: Key };
type Floater = { x: number; y: number; text: string; color: Key; start: number; big: boolean };
export type Effects = { rings: Ring[]; floaters: Floater[]; particles: Particle<Key>[]; chain: number; chainAt: number };
export const noEffects = (): Effects => ({ rings: [], floaters: [], particles: [], chain: 0, chainAt: 0 });

const PEG_COLOR: Record<PegKind, Key> = { peg: "accent", goal: "warn", power: "ok", bumper: "text" };

export function feedEffects(fx: Effects, events: Ev[], now: number, bonusText: (e: Extract<Ev, { type: "bonus" }>) => string): void {
  for (const e of events) {
    switch (e.type) {
      case "light":
        fx.rings.push({ x: e.x, y: e.y, r: 16 + Math.min(14, e.chain), start: now, color: PEG_COLOR[e.kind] });
        fx.floaters.push({ x: e.x, y: e.y - 12, text: String(e.pts), color: "text", start: now, big: false });
        fx.chain = e.chain;
        fx.chainAt = now;
        break;
      case "bonus":
        fx.floaters.push({ x: Math.max(70, Math.min(WORLD_W - 70, e.x)), y: e.y, text: bonusText(e), color: "warn", start: now, big: true });
        break;
      case "pop":
        sprayParticles(fx.particles, { x: e.x, y: e.y, count: 5, speed: 90, kind: PEG_COLOR[e.kind], cap: 260 });
        break;
      case "power":
        fx.rings.push({ x: e.x, y: e.y, r: 34, start: now, color: "ok" });
        break;
      case "catch":
        fx.rings.push({ x: e.x, y: CATCH_Y, r: 30, start: now, color: "ok" });
        break;
      case "lastGoal":
        fx.rings.push({ x: e.x, y: e.y, r: 90, start: now, color: "warn" });
        break;
      default:
        break;
    }
  }
  if (fx.rings.length > 40) fx.rings.splice(0, fx.rings.length - 40);
  if (fx.floaters.length > 40) fx.floaters.splice(0, fx.floaters.length - 40);
}

export function stepEffects(fx: Effects, dt: number): void {
  fx.particles = stepParticles(fx.particles, dt, 260);
}

// ---- pegs

function glyph(ctx: Ctx, id: PowerId, x: number, y: number): void {
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  switch (id) {
    case "split":
      ctx.moveTo(x, y + 4);
      ctx.lineTo(x, y);
      ctx.lineTo(x - 3.5, y - 4);
      ctx.moveTo(x, y);
      ctx.lineTo(x + 3.5, y - 4);
      ctx.stroke();
      break;
    case "bloom":
      for (let k = 0; k < 4; k += 1) {
        const a = (k / 4) * Math.PI;
        ctx.moveTo(x - Math.cos(a) * 4, y - Math.sin(a) * 4);
        ctx.lineTo(x + Math.cos(a) * 4, y + Math.sin(a) * 4);
      }
      ctx.stroke();
      break;
    case "guide":
      for (const off of [-3.5, 0, 3.5]) {
        ctx.moveTo(x + off + 1, y - off);
        ctx.arc(x + off, y - off, 1, 0, TAU);
      }
      ctx.fill();
      break;
    case "heavy":
      ctx.arc(x, y, 3.6, 0, TAU);
      ctx.fill();
      break;
    case "wide":
      ctx.moveTo(x - 4.5, y - 2.5);
      ctx.lineTo(x - 4.5, y + 2.5);
      ctx.lineTo(x + 4.5, y + 2.5);
      ctx.lineTo(x + 4.5, y - 2.5);
      ctx.stroke();
      break;
    case "magnet":
      ctx.arc(x, y - 0.5, 3.5, 0, Math.PI);
      ctx.moveTo(x - 3.5, y - 0.5);
      ctx.lineTo(x - 3.5, y - 4);
      ctx.moveTo(x + 3.5, y - 0.5);
      ctx.lineTo(x + 3.5, y - 4);
      ctx.stroke();
      break;
    case "extra":
      ctx.moveTo(x - 4, y);
      ctx.lineTo(x + 4, y);
      ctx.moveTo(x, y - 4);
      ctx.lineTo(x, y + 4);
      ctx.stroke();
      break;
    case "drift":
      ctx.moveTo(x - 4.5, y + 1);
      ctx.quadraticCurveTo(x - 2.2, y - 4, x, y);
      ctx.quadraticCurveTo(x + 2.2, y + 4, x + 4.5, y - 1);
      ctx.stroke();
      break;
  }
}

/** One peg, as the board draws it. Also used for the legend beside the board. */
export function drawPeg(ctx: Ctx, pal: Palette, kind: PegKind, power: PowerId | null, x: number, y: number, r: number, lit: boolean): void {
  if (kind === "bumper") {
    ctx.beginPath();
    ctx.arc(x, y, r - 1.5, 0, TAU);
    ctx.fillStyle = pal.panel;
    ctx.fill();
    ctx.strokeStyle = pal.text;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, r * 0.3, 0, TAU);
    ctx.fillStyle = pal.text;
    ctx.fill();
    return;
  }
  ctx.beginPath();
  if (kind === "goal") {
    const d = r + 2.5;
    ctx.moveTo(x, y - d);
    ctx.lineTo(x + d, y);
    ctx.lineTo(x, y + d);
    ctx.lineTo(x - d, y);
    ctx.closePath();
  } else if (kind === "power") ctx.roundRect(x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2, 3);
  else ctx.arc(x, y, r, 0, TAU);
  const color = pal[PEG_COLOR[kind]];
  if (lit) {
    ctx.fillStyle = pal.text;
    ctx.fill();
  } else if (kind === "peg") {
    ctx.fillStyle = pal.panel;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.fillStyle = ctx.strokeStyle = pal.bg;
  if (kind === "goal") {
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, TAU);
    ctx.fill();
  } else if (kind === "power" && power) glyph(ctx, power, x, y);
}

export type DrawOptions = {
  fx: Effects;
  now: number;
  /** No motion-only decoration (reduced motion, or effects switched off). */
  still: boolean;
  /** The liquid is showing underneath: leave the background clear. */
  clear: boolean;
  aim: number;
  preview: number[];
};

export function draw(ctx: Ctx, w: World, pal: Palette, scale: number, o: DrawOptions): void {
  const { fx, now, still } = o;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  if (o.clear) ctx.clearRect(0, 0, WORLD_W, WORLD_H);
  else {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  }
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // The path a ball would take: dots, fading out.
  if (w.phase === "aim" && o.preview.length >= 4) {
    ctx.fillStyle = pal.text;
    const n = o.preview.length / 2;
    for (let i = 1; i < n; i += 1) {
      ctx.globalAlpha = 0.6 * (1 - i / n) + 0.12;
      ctx.beginPath();
      ctx.arc(o.preview[i * 2]!, o.preview[i * 2 + 1]!, 1.6, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  for (const p of w.pegs) {
    if (p.lit && !still) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 4 + Math.sin(now / 160 + p.id) * 1.2, 0, TAU);
      ctx.fillStyle = pal[PEG_COLOR[p.kind]];
      ctx.globalAlpha = 0.28;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    drawPeg(ctx, pal, p.kind, p.power, p.x, p.y, p.r, p.lit);
  }

  // The cup: a shallow bracket sliding along the bottom.
  const cx = catcherX(w.time);
  const half = catcherWidth(w) / 2;
  ctx.strokeStyle = w.wideShots > 0 ? pal.ok : pal.text;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - half, CATCH_Y - 4);
  ctx.lineTo(cx - half + 7, CATCH_Y + 12);
  ctx.lineTo(cx + half - 7, CATCH_Y + 12);
  ctx.lineTo(cx + half, CATCH_Y - 4);
  ctx.stroke();

  // The launcher, turned to the aim.
  const ax = Math.sin(o.aim);
  const ay = Math.cos(o.aim);
  ctx.strokeStyle = pal.muted;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(LAUNCH_X, LAUNCH_Y);
  ctx.lineTo(LAUNCH_X + ax * 20, LAUNCH_Y + ay * 20);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(LAUNCH_X, LAUNCH_Y, 11, 0, TAU);
  ctx.fillStyle = pal.panel;
  ctx.fill();
  ctx.strokeStyle = pal.text;
  ctx.lineWidth = 2;
  ctx.stroke();
  if (w.phase === "aim") {
    ctx.beginPath();
    ctx.arc(LAUNCH_X + ax * 16, LAUNCH_Y + ay * 16, BALL_R, 0, TAU);
    ctx.fillStyle = pal.text;
    ctx.fill();
  }

  // Balls waiting, top left; goal pegs left, top right.
  ctx.fillStyle = pal.text;
  const shown = Math.min(w.ballsLeft, 12);
  for (let i = 0; i < shown; i += 1) {
    ctx.beginPath();
    ctx.arc(14 + i * 13, 16, 4.5, 0, TAU);
    ctx.fill();
  }
  ctx.font = "bold 12px sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  if (w.ballsLeft > shown) ctx.fillText(`+${w.ballsLeft - shown}`, 14 + shown * 13, 17);
  ctx.textAlign = "right";
  ctx.fillText(String(w.goalsLeft), WORLD_W - 28, 17);
  drawPeg(ctx, pal, "goal", null, WORLD_W - 15, 16, 4, false);

  for (const b of w.balls) {
    const v = Math.hypot(b.vx, b.vy) || 1;
    if (!still) {
      ctx.strokeStyle = pal.muted;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = BALL_R;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - (b.vx / v) * Math.min(22, v * 0.04), b.y - (b.vy / v) * Math.min(22, v * 0.04));
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    ctx.arc(b.x, b.y, BALL_R, 0, TAU);
    ctx.fillStyle = pal.text;
    ctx.fill();
    if (b.heavy > 0) {
      ctx.strokeStyle = pal.warn;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(b.x, b.y, BALL_R + 3, 0, TAU);
      ctx.stroke();
    }
  }

  // ---- effects
  for (const ring of fx.rings) {
    const k = (now - ring.start) / 380;
    if (k >= 1) continue;
    ctx.globalAlpha = (1 - k) * 0.7;
    ctx.strokeStyle = pal[ring.color];
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.r * (still ? 1 : 0.4 + 0.6 * k), 0, TAU);
    ctx.stroke();
  }
  if (!still) {
    for (const p of fx.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = pal[p.kind];
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
  }
  ctx.textAlign = "center";
  for (const f of fx.floaters) {
    const life = f.big ? 1500 : 700;
    const k = (now - f.start) / life;
    if (k >= 1) continue;
    ctx.globalAlpha = 1 - k * k;
    ctx.font = f.big ? "bold 15px sans-serif" : "bold 10px sans-serif";
    ctx.fillStyle = pal[f.color];
    ctx.fillText(f.text, f.x, f.y - (still ? 0 : k * (f.big ? 26 : 14)));
  }
  ctx.globalAlpha = 1;

  // The chain, counted beside the leading ball.
  const lead = w.balls[0];
  if (lead && fx.chain >= 2 && w.phase === "fly") {
    const pulse = still ? 0 : Math.max(0, 1 - (now - fx.chainAt) / 180);
    ctx.font = `bold ${13 + pulse * 5}px sans-serif`;
    ctx.fillStyle = pal.warn;
    ctx.fillText(`×${fx.chain}`, Math.max(20, Math.min(WORLD_W - 20, lead.x + 20)), lead.y - 14);
  }
}
