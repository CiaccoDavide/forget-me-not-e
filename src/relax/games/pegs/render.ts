/**
 * Pebblefall (#178): canvas drawing from theme CSS variables.
 */
import {
  BALL_R,
  CATCHER_Y,
  LAUNCH_Y,
  PEG_R,
  WORLD_H,
  WORLD_W,
  aimPreview,
  type PowerKind,
  type World,
} from "./engine";

export type Rgb = [number, number, number];

export type Palette = {
  bg: string;
  text: string;
  muted: string;
  accent: string;
  ok: string;
  warn: string;
  danger: string;
  rgb: Record<"text" | "muted" | "accent" | "ok" | "warn" | "danger", Rgb>;
};

function cssVar(el: Element, name: string, fallback: string): string {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  return v || fallback;
}

function parseRgb(c: string): Rgb {
  const m = c.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  if (c.startsWith("#") && c.length >= 7) {
    return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  }
  return [180, 180, 180];
}

export function readPalette(el: Element): Palette {
  const text = cssVar(el, "--text", "#e8e6e3");
  const muted = cssVar(el, "--muted", "#9a9690");
  const accent = cssVar(el, "--accent", "#6aa4ff");
  const ok = cssVar(el, "--ok", "#6bcb8a");
  const warn = cssVar(el, "--warn", "#e0a86a");
  const danger = cssVar(el, "--danger", "#e07070");
  const bg = cssVar(el, "--bg", "#12141a");
  return {
    bg,
    text,
    muted,
    accent,
    ok,
    warn,
    danger,
    rgb: {
      text: parseRgb(text),
      muted: parseRgb(muted),
      accent: parseRgb(accent),
      ok: parseRgb(ok),
      warn: parseRgb(warn),
      danger: parseRgb(danger),
    },
  };
}

export const POWER_GLYPH: Record<PowerKind, string> = {
  split: "✶",
  bloom: "❋",
  guide: "◎",
  heavy: "●",
  wide: "↔",
  magnet: "∩",
  extra: "+",
  drift: "◌",
};

function pegPath(ctx: CanvasRenderingContext2D, x: number, y: number, goal: boolean, power: PowerKind | null): void {
  ctx.beginPath();
  if (goal) {
    // Diamond goal.
    ctx.moveTo(x, y - PEG_R);
    ctx.lineTo(x + PEG_R, y);
    ctx.lineTo(x, y + PEG_R);
    ctx.lineTo(x - PEG_R, y);
    ctx.closePath();
  } else if (power) {
    // Hex power peg.
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const px = x + Math.cos(a) * PEG_R;
      const py = y + Math.sin(a) * PEG_R;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else {
    ctx.arc(x, y, PEG_R, 0, Math.PI * 2);
  }
}

export function draw(
  ctx: CanvasRenderingContext2D,
  w: World,
  pal: Palette,
  opts: { effects: boolean; time: number; pulse: number },
): void {
  ctx.clearRect(0, 0, WORLD_W, WORLD_H);
  ctx.fillStyle = pal.bg;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.globalAlpha = 1;

  // Soft floor line.
  ctx.strokeStyle = pal.muted;
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.moveTo(12, CATCHER_Y + 8);
  ctx.lineTo(WORLD_W - 12, CATCHER_Y + 8);
  ctx.stroke();
  ctx.globalAlpha = 1;

  for (const peg of w.pegs) {
    if (peg.cleared) continue;
    const glow = peg.lit ? 0.55 + Math.sin(opts.time * 8 + peg.id) * 0.2 : 0;
    if (opts.effects && glow > 0) {
      ctx.fillStyle = peg.goal ? pal.warn : pal.accent;
      ctx.globalAlpha = glow * opts.pulse;
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, PEG_R + 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    pegPath(ctx, peg.x, peg.y, peg.goal, peg.power);
    ctx.fillStyle = peg.goal ? pal.warn : peg.power ? pal.ok : pal.text;
    ctx.globalAlpha = peg.lit ? 1 : 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pal.muted;
    ctx.lineWidth = 1.2;
    pegPath(ctx, peg.x, peg.y, peg.goal, peg.power);
    ctx.stroke();
    if (peg.power) {
      ctx.fillStyle = pal.bg;
      ctx.font = "10px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(POWER_GLYPH[peg.power], peg.x, peg.y + 0.5);
    }
  }

  // Catcher.
  const half = w.catcher.w / 2;
  ctx.fillStyle = pal.accent;
  ctx.globalAlpha = 0.9;
  ctx.fillRect(w.catcher.x - half, CATCHER_Y, w.catcher.w, 12);
  ctx.globalAlpha = 1;

  // Aim preview.
  if (w.phase === "aim") {
    const pts = aimPreview(w);
    ctx.strokeStyle = pal.muted;
    ctx.globalAlpha = 0.55;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    // Launcher.
    ctx.fillStyle = pal.text;
    ctx.beginPath();
    ctx.arc(WORLD_W / 2, LAUNCH_Y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const ball of w.balls) {
    ctx.fillStyle = pal.text;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    if (opts.effects && ball.chain > 1) {
      ctx.strokeStyle = pal.accent;
      ctx.globalAlpha = Math.min(1, 0.3 + ball.chain * 0.08);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, BALL_R + 3 + Math.min(8, ball.chain), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = pal.accent;
      ctx.font = "11px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText(String(ball.chain), ball.x, ball.y - BALL_R - 8);
    }
  }

  if (w.phase === "cleared" || w.phase === "over") {
    ctx.fillStyle = pal.bg;
    ctx.globalAlpha = 0.45;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    ctx.globalAlpha = 1;
    ctx.fillStyle = pal.text;
    ctx.font = "600 22px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(w.phase === "cleared" ? "Board clear" : "Out of balls", WORLD_W / 2, WORLD_H / 2 - 8);
    ctx.font = "14px ui-sans-serif, system-ui, sans-serif";
    ctx.fillStyle = pal.muted;
    ctx.fillText(`Score ${w.score}`, WORLD_W / 2, WORLD_H / 2 + 18);
  }
}
