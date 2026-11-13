/**
 * Inkbreak (#133, #151): draws the world on the 2D gameplay canvas, with
 * colours from the theme tokens. Every brick kind and power-up has its own
 * shape or mark, never colour alone.
 */
import { RING_SECONDS, fxTrail, type Fx } from "./effects";
import type { Rgb } from "../../fluid";
import {
  BALL_R,
  BRICK_H,
  BRICK_W,
  NEGATIVE_POWERS,
  PADDLE_H,
  PADDLE_Y,
  POWER_UP_SIZE,
  SHIELD_Y,
  WORLD_H,
  WORLD_W,
  paddleWidth,
  type Brick,
  type BrickKind,
  type PowerKind,
  type World,
} from "./physics";

type PaletteKey = "bg" | "line" | "text" | "muted" | "accent" | "ok" | "warn" | "danger";
export type Palette = Record<PaletteKey, string> & { rgb: Record<PaletteKey, Rgb> };

export const POWER_GLYPH: Record<PowerKind, string> = {
  wide: "↔",
  multi: "⁂",
  slow: "◷",
  life: "♥",
  laser: "⇈",
  sticky: "⊙",
  fire: "✹",
  heavy: "●",
  bomb: "✸",
  shield: "▂",
  magnet: "∩",
  fast: "»",
  shrink: "›‹",
  reverse: "⇆",
  fog: "≋",
};

const BRICK_COLOR: Record<BrickKind, PaletteKey> = {
  normal: "accent",
  tough: "warn",
  solid: "muted",
  explosive: "danger",
  carrier: "ok",
  moving: "text",
};

export function brickColorKey(kind: BrickKind): PaletteKey {
  return BRICK_COLOR[kind];
}

/**
 * Resolve any CSS colour to 0..1 RGB through a 1×1 canvas. Translucent
 * colours (the inset surface is one) are composited over `under`.
 */
function toRgb(probe: CanvasRenderingContext2D | null, color: string, under: string, fallback: Rgb): Rgb {
  if (!probe) return fallback;
  try {
    probe.globalAlpha = 1;
    probe.fillStyle = "#000";
    probe.fillRect(0, 0, 1, 1);
    probe.fillStyle = under;
    probe.fillRect(0, 0, 1, 1);
    probe.fillStyle = color;
    probe.fillRect(0, 0, 1, 1);
    const d = probe.getImageData(0, 0, 1, 1).data;
    return [d[0]! / 255, d[1]! / 255, d[2]! / 255];
  } catch {
    return fallback;
  }
}

export function readPalette(el: Element): Palette {
  const cs = getComputedStyle(el);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  const page = v("--bg", "#0c0e12");
  const probeCanvas = document.createElement("canvas");
  probeCanvas.width = 1;
  probeCanvas.height = 1;
  const probe = probeCanvas.getContext("2d", { willReadFrequently: true });
  // The field sits on the inset surface, which is a translucent wash over
  // the page: flatten it so bricks cut-outs and the liquid match it exactly.
  const field = toRgb(probe, v("--surface-inset", "transparent"), page, [0.05, 0.06, 0.08]);
  const colors: Record<PaletteKey, string> = {
    bg: `rgb(${field.map((c) => Math.round(c * 255)).join(", ")})`,
    line: v("--line-strong", "#444"),
    text: v("--text", "#eee"),
    muted: v("--muted", "#888"),
    accent: v("--accent", "#8eb4d8"),
    ok: v("--ok", "#7faf96"),
    warn: v("--warn", "#d4b06a"),
    danger: v("--danger", "#c97a7a"),
  };
  const rgb = {} as Record<PaletteKey, Rgb>;
  for (const key of Object.keys(colors) as PaletteKey[]) {
    rgb[key] = key === "bg" ? field : toRgb(probe, colors[key], colors.bg, [0.8, 0.8, 0.8]);
  }
  return { ...colors, rgb };
}

function drawBrick(ctx: CanvasRenderingContext2D, b: Brick, pal: Palette): void {
  const { x, y } = b;
  switch (b.kind) {
    case "solid": {
      // Unbreakable: outline with hatching.
      ctx.strokeStyle = pal.muted;
      ctx.strokeRect(x + 0.75, y + 0.75, BRICK_W - 1.5, BRICK_H - 1.5);
      ctx.beginPath();
      for (let hx = x - BRICK_H; hx < x + BRICK_W; hx += 7) {
        const x0 = Math.max(x, hx);
        const x1 = Math.min(x + BRICK_W, hx + BRICK_H);
        ctx.moveTo(x0, y + BRICK_H - (x0 - hx));
        ctx.lineTo(x1, y + BRICK_H - (x1 - hx));
      }
      ctx.stroke();
      return;
    }
    case "tough":
      // Two-hit: filled with an inner frame.
      ctx.fillStyle = pal.warn;
      ctx.fillRect(x, y, BRICK_W, BRICK_H);
      ctx.strokeStyle = pal.bg;
      ctx.strokeRect(x + 3.5, y + 3.5, BRICK_W - 7, BRICK_H - 7);
      break;
    case "explosive": {
      // Filled, with a four-point star cut out of the middle.
      ctx.fillStyle = pal.danger;
      ctx.fillRect(x, y, BRICK_W, BRICK_H);
      const cx = x + BRICK_W / 2;
      const cy = y + BRICK_H / 2;
      ctx.fillStyle = pal.bg;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 7);
      ctx.lineTo(cx + 2, cy - 2);
      ctx.lineTo(cx + 9, cy);
      ctx.lineTo(cx + 2, cy + 2);
      ctx.lineTo(cx, cy + 7);
      ctx.lineTo(cx - 2, cy + 2);
      ctx.lineTo(cx - 9, cy);
      ctx.lineTo(cx - 2, cy - 2);
      ctx.closePath();
      ctx.fill();
      return;
    }
    case "carrier": {
      // Filled, with a ring: there is a token inside.
      ctx.fillStyle = pal.ok;
      ctx.fillRect(x, y, BRICK_W, BRICK_H);
      ctx.strokeStyle = pal.bg;
      ctx.beginPath();
      ctx.arc(x + BRICK_W / 2, y + BRICK_H / 2, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    case "moving": {
      // Outlined, with chevrons pointing where it is heading.
      ctx.fillStyle = pal.bg;
      ctx.fillRect(x, y, BRICK_W, BRICK_H);
      ctx.strokeStyle = pal.text;
      ctx.strokeRect(x + 0.75, y + 0.75, BRICK_W - 1.5, BRICK_H - 1.5);
      const dir = (b.vx ?? 1) >= 0 ? 1 : -1;
      const cx = x + BRICK_W / 2;
      const cy = y + BRICK_H / 2;
      ctx.beginPath();
      for (const off of [-6, 2]) {
        ctx.moveTo(cx + dir * off, cy - 4);
        ctx.lineTo(cx + dir * (off + 4), cy);
        ctx.lineTo(cx + dir * off, cy + 4);
      }
      ctx.stroke();
      break;
    }
    default:
      ctx.fillStyle = pal.accent;
      ctx.fillRect(x, y, BRICK_W, BRICK_H);
      return;
  }
  // Two-hit kinds crack after the first hit.
  if (b.hp === 1) {
    ctx.strokeStyle = b.kind === "moving" ? pal.text : pal.bg;
    ctx.beginPath();
    ctx.moveTo(x + BRICK_W * 0.3, y);
    ctx.lineTo(x + BRICK_W * 0.45, y + BRICK_H * 0.55);
    ctx.lineTo(x + BRICK_W * 0.4, y + BRICK_H);
    ctx.moveTo(x + BRICK_W * 0.45, y + BRICK_H * 0.55);
    ctx.lineTo(x + BRICK_W * 0.7, y + BRICK_H);
    ctx.stroke();
  }
}

export type DrawOptions = {
  /** Particles, trails, shake and transitions (off with reduced motion). */
  effects: boolean;
  /** Seconds, for gentle idle animation of the fog. */
  time: number;
};

export function draw(
  ctx: CanvasRenderingContext2D,
  world: World,
  pal: Palette,
  scale: number,
  fx: Fx,
  opts: DrawOptions,
): void {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, WORLD_W, WORLD_H);
  if (opts.effects && fx.shake > 0) {
    ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);
  }
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 1;

  let lowest = 0;
  let highest = WORLD_H;
  for (const b of world.bricks) {
    if (b.hp <= 0) continue;
    drawBrick(ctx, b, pal);
    lowest = Math.max(lowest, b.y + BRICK_H);
    highest = Math.min(highest, b.y);
  }

  // Fog: the liquid thickens over the lower half of the pile.
  if (world.timers.fog > 0 && lowest > highest) {
    const top = highest + (lowest - highest) * 0.45;
    const strength = Math.min(1, world.timers.fog / 0.6) * 0.9;
    const grad = ctx.createLinearGradient(0, top - 14, 0, top + 10);
    grad.addColorStop(0, "transparent");
    grad.addColorStop(1, pal.muted);
    ctx.globalAlpha = strength;
    ctx.fillStyle = grad;
    ctx.fillRect(0, top - 14, WORLD_W, 24);
    ctx.fillStyle = pal.muted;
    ctx.fillRect(0, top + 10, WORLD_W, lowest - top + 4);
    ctx.strokeStyle = pal.bg;
    ctx.beginPath();
    const drift = opts.effects ? opts.time * 14 : 0;
    for (let y = top + 16; y < lowest + 10; y += 13) {
      for (let x = -40 + ((drift + y * 3) % 40); x < WORLD_W; x += 40) {
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + 7, y - 4, x + 14, y);
        ctx.quadraticCurveTo(x + 21, y + 4, x + 28, y);
      }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  if (opts.effects) {
    for (const p of fx.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.kind === "spark" ? pal.text : pal[BRICK_COLOR[p.kind]];
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = pal.text;
  for (const s of world.shots) ctx.fillRect(s.x - 1.25, s.y - 6, 2.5, 9);

  if (world.shield) {
    ctx.strokeStyle = pal.ok;
    ctx.setLineDash([10, 5]);
    ctx.beginPath();
    ctx.moveTo(4, SHIELD_Y);
    ctx.lineTo(WORLD_W - 4, SHIELD_Y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.font = "bold 12px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const r = POWER_UP_SIZE / 2;
  for (const p of world.powerUps) {
    const bad = NEGATIVE_POWERS.includes(p.kind);
    ctx.fillStyle = pal.bg;
    ctx.strokeStyle = bad ? pal.danger : pal.ok;
    ctx.beginPath();
    if (bad) {
      // Hindrances are diamonds, helpers are circles.
      ctx.moveTo(p.x, p.y - r - 3);
      ctx.lineTo(p.x + r + 3, p.y);
      ctx.lineTo(p.x, p.y + r + 3);
      ctx.lineTo(p.x - r - 3, p.y);
      ctx.closePath();
    } else {
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pal.text;
    ctx.fillText(POWER_GLYPH[p.kind], p.x, p.y + 0.5);
  }

  // Paddle, with marks for what it currently does.
  const pw = paddleWidth(world);
  const left = world.paddleX - pw / 2;
  ctx.fillStyle = pal.text;
  ctx.fillRect(left, PADDLE_Y, pw, PADDLE_H);
  if (world.timers.laser > 0) {
    ctx.fillRect(left + 3, PADDLE_Y - 5, 4, 5);
    ctx.fillRect(left + pw - 7, PADDLE_Y - 5, 4, 5);
  }
  if (world.timers.sticky > 0) {
    ctx.strokeStyle = pal.ok;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(left, PADDLE_Y - 1.5);
    ctx.lineTo(left + pw, PADDLE_Y - 1.5);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (world.timers.reverse > 0) {
    ctx.strokeStyle = pal.danger;
    ctx.strokeRect(left - 2.5, PADDLE_Y - 2.5, pw + 5, PADDLE_H + 5);
  }
  if (world.timers.magnet > 0) {
    ctx.strokeStyle = pal.ok;
    ctx.beginPath();
    ctx.arc(world.paddleX, PADDLE_Y + PADDLE_H, pw / 2 + 5, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }

  const fire = world.timers.fire > 0;
  const heavy = world.timers.heavy > 0;
  const ballColor = fire ? pal.danger : pal.text;
  if (world.phase === "serve") {
    ctx.fillStyle = pal.text;
    ctx.beginPath();
    ctx.arc(world.paddleX, PADDLE_Y - BALL_R - 1, BALL_R, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const b of world.balls) {
    if (opts.effects) {
      const trail = fxTrail(fx, b);
      const n = trail.length / 2;
      ctx.fillStyle = ballColor;
      for (let i = 0; i < n - 1; i += 1) {
        const k = (i + 1) / n;
        ctx.globalAlpha = k * (fire ? 0.5 : 0.28);
        ctx.beginPath();
        ctx.arc(trail[i * 2]!, trail[i * 2 + 1]!, BALL_R * (0.35 + 0.6 * k), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = ballColor;
    ctx.beginPath();
    ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    if (heavy) {
      ctx.strokeStyle = pal.text;
      ctx.beginPath();
      ctx.arc(b.x, b.y, BALL_R + 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (fire) {
      ctx.fillStyle = pal.bg;
      ctx.beginPath();
      ctx.arc(b.x, b.y, BALL_R * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (world.bombs > 0 && world.balls.length > 0) {
    // Armed: a dashed ring around every ball.
    ctx.strokeStyle = pal.danger;
    ctx.setLineDash([3, 3]);
    for (const b of world.balls) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, BALL_R + 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  if (opts.effects) {
    if (fx.ring >= 0) {
      const k = fx.ring / RING_SECONDS;
      ctx.globalAlpha = (1 - k) * 0.7;
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 3 + 10 * (1 - k);
      ctx.beginPath();
      ctx.arc(WORLD_W / 2, WORLD_H * 0.4, 30 + k * WORLD_H * 0.75, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 1;
    }
    if (fx.dim > 0) {
      ctx.globalAlpha = fx.dim * 0.35;
      ctx.fillStyle = pal.bg;
      ctx.fillRect(-10, -10, WORLD_W + 20, WORLD_H + 20);
      ctx.globalAlpha = 1;
    }
  }
}
