/**
 * Inkstrike (#180): draws a room. Every brick kind has its own mark, so
 * nothing depends on colour alone; colours come from the theme tokens.
 */
import type { BrickKind } from "./content";
import { ballSpeed, phasedOut, type Brick, type World } from "./engine";
import { BALL_R, BRICK_H, BRICK_W, WORLD_H, WORLD_W } from "./field";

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

const FILL: Record<BrickKind, keyof Palette> = {
  plain: "accent",
  gold: "warn",
  armored: "muted",
  shooter: "danger",
  thorn: "danger",
  mender: "ok",
  splitter: "accent",
  bomb: "danger",
  magnet: "text",
  booster: "ok",
  phase: "accent",
  mover: "text",
  spawner: "warn",
  shard: "accent",
  wall: "line",
  boss: "danger",
};

function mark(ctx: Ctx, b: Brick, pal: Palette): void {
  const { x, y } = b;
  const cx = x + b.w / 2;
  const cy = y + b.h / 2;
  ctx.strokeStyle = pal.bg;
  ctx.fillStyle = pal.bg;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  switch (b.kind) {
    case "gold":
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case "armored":
      ctx.strokeRect(x + 3.5, y + 3.5, b.w - 7, b.h - 7);
      break;
    case "shooter":
      // A muzzle pointing down; it swells just before firing.
      ctx.moveTo(cx - 7, cy - 4);
      ctx.lineTo(cx + 7, cy - 4);
      ctx.lineTo(cx, cy + 6);
      ctx.closePath();
      ctx.fill();
      if (b.t < 0.5 && b.shock <= 0) {
        ctx.fillStyle = pal.warn;
        ctx.beginPath();
        ctx.arc(cx, y + b.h + 2, 3 + (0.5 - b.t) * 6, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case "thorn":
      for (let sx = x + 4; sx < x + b.w - 3; sx += 9) {
        ctx.moveTo(sx, y + b.h - 3);
        ctx.lineTo(sx + 4, y + 4);
        ctx.lineTo(sx + 8, y + b.h - 3);
      }
      ctx.stroke();
      break;
    case "mender":
      ctx.fillRect(cx - 1.5, cy - 6, 3, 12);
      ctx.fillRect(cx - 6, cy - 1.5, 12, 3);
      break;
    case "splitter":
      ctx.moveTo(cx, y + 2);
      ctx.lineTo(cx - 3, cy);
      ctx.lineTo(cx + 3, cy);
      ctx.lineTo(cx, y + b.h - 2);
      ctx.stroke();
      break;
    case "bomb":
      ctx.arc(cx - 2, cy + 1, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx + 2, cy - 4);
      ctx.lineTo(cx + 8, cy - 7);
      ctx.stroke();
      break;
    case "magnet":
      ctx.lineWidth = 3;
      ctx.arc(cx, cy - 1, 5, 0, Math.PI);
      ctx.moveTo(cx - 5, cy - 1);
      ctx.lineTo(cx - 5, cy - 6);
      ctx.moveTo(cx + 5, cy - 1);
      ctx.lineTo(cx + 5, cy - 6);
      ctx.stroke();
      break;
    case "booster":
      for (const off of [-7, 0, 7]) {
        ctx.moveTo(cx + off - 3, cy + 4);
        ctx.lineTo(cx + off, cy - 4);
        ctx.lineTo(cx + off + 3, cy + 4);
      }
      ctx.stroke();
      break;
    case "mover":
      ctx.moveTo(cx - 12, cy);
      ctx.lineTo(cx + 12, cy);
      ctx.moveTo(cx - 8, cy - 4);
      ctx.lineTo(cx - 12, cy);
      ctx.lineTo(cx - 8, cy + 4);
      ctx.moveTo(cx + 8, cy - 4);
      ctx.lineTo(cx + 12, cy);
      ctx.lineTo(cx + 8, cy + 4);
      ctx.stroke();
      break;
    case "spawner":
      ctx.strokeRect(cx - 8, cy - 5, 16, 10);
      ctx.strokeRect(cx - 4, cy - 2, 8, 4);
      break;
    default:
      break;
  }
}

function drawBrick(ctx: Ctx, b: Brick, pal: Palette, w: World, bossName: string): void {
  const out = phasedOut(w, b);
  ctx.globalAlpha = 1;
  if (b.kind === "phase") {
    // Solid when it can be hit, a dashed ghost when it cannot.
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1.5;
    if (out) {
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
      ctx.setLineDash([]);
      return;
    }
    ctx.fillStyle = pal.accent;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = pal.bg;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(b.x + 3.5, b.y + 3.5, b.w - 7, b.h - 7);
    ctx.setLineDash([]);
  } else if (b.boss) {
    ctx.fillStyle = pal.panel;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = pal.danger;
    ctx.lineWidth = b.phase === 2 ? 4 : 2.5;
    ctx.strokeRect(b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3);
    // Health bar and name.
    ctx.fillStyle = pal.line;
    ctx.fillRect(b.x + 8, b.y + 7, b.w - 16, 5);
    ctx.fillStyle = pal.danger;
    ctx.fillRect(b.x + 8, b.y + 7, ((b.w - 16) * Math.max(0, b.hp)) / b.maxHp, 5);
    ctx.fillStyle = pal.text;
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(bossName + (b.phase === 2 ? " ‼" : ""), b.x + b.w / 2, b.y + b.h / 2 + 6);
  } else {
    ctx.fillStyle = pal[FILL[b.kind]];
    if (b.kind === "wall") {
      ctx.strokeStyle = pal.muted;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(b.x + 0.75, b.y + 0.75, b.w - 1.5, b.h - 1.5);
      ctx.strokeStyle = pal.muted;
      ctx.beginPath();
      for (let hx = b.x - b.h; hx < b.x + b.w; hx += 7) {
        const x0 = Math.max(b.x, hx);
        const x1 = Math.min(b.x + b.w, hx + b.h);
        ctx.moveTo(x0, b.y + b.h - (x0 - hx));
        ctx.lineTo(x1, b.y + b.h - (x1 - hx));
      }
      ctx.stroke();
      return;
    }
    ctx.fillRect(b.x, b.y, b.w, b.h);
    mark(ctx, b, pal);
  }
  // Health left, as a number, once it is more than one hit away.
  if (!b.boss && b.hp > 1 && b.w > 30) {
    ctx.fillStyle = pal.bg;
    ctx.font = "bold 10px sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(String(b.hp), b.x + b.w - 3, b.y + b.h / 2 + 0.5);
  }
  // Maluses: flame, crack, zigzag.
  let sx = b.x + 5;
  ctx.lineWidth = 1.5;
  if (b.burn > 0) {
    ctx.fillStyle = pal.warn;
    ctx.beginPath();
    ctx.moveTo(sx - 3, b.y + 1);
    ctx.lineTo(sx, b.y - 6);
    ctx.lineTo(sx + 3, b.y + 1);
    ctx.closePath();
    ctx.fill();
    sx += 9;
  }
  if (b.brittle > 0) {
    ctx.strokeStyle = pal.text;
    ctx.beginPath();
    ctx.moveTo(sx - 3, b.y - 5);
    ctx.lineTo(sx, b.y - 1);
    ctx.lineTo(sx - 2, b.y + 3);
    ctx.moveTo(sx, b.y - 1);
    ctx.lineTo(sx + 4, b.y + 2);
    ctx.stroke();
    sx += 9;
  }
  if (b.shock > 0) {
    ctx.strokeStyle = pal.accent;
    ctx.beginPath();
    ctx.moveTo(sx - 3, b.y - 5);
    ctx.lineTo(sx + 1, b.y - 2);
    ctx.lineTo(sx - 2, b.y);
    ctx.lineTo(sx + 3, b.y + 3);
    ctx.stroke();
  }
}

export type DrawOptions = {
  bossName: (boss: NonNullable<Brick["boss"]>) => string;
  /** Aura radius to show around the ball, or 0. */
  aura: number;
  shake: number;
  /** Where the pointer is, to show where a turn would send the ball. */
  aim: { x: number; y: number } | null;
  /** Shown while the room waits for the first input. */
  waiting: string | null;
};

/** One brick of a kind, drawn at the origin: for the legend beside the field. */
export function drawBrickIcon(ctx: Ctx, kind: BrickKind | "bumper", pal: Palette, scale: number): void {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, BRICK_W, BRICK_H);
  if (kind === "bumper") {
    ctx.fillStyle = pal.panel;
    ctx.strokeStyle = pal.text;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(BRICK_W / 2, BRICK_H / 2, BRICK_H / 2 - 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pal.text;
    ctx.beginPath();
    ctx.arc(BRICK_W / 2, BRICK_H / 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const b = { id: 0, kind, boss: null, x: 0, y: 0, w: BRICK_W, h: BRICK_H, hp: 1, maxHp: 1, t: 99, t2: 0, vx: 0, burn: 0, burnTick: 0, brittle: 0, shock: 0, phase: 1, overloadAt: 0, piercedAt: 0 } satisfies Brick;
  drawBrick(ctx, b, pal, { time: 0 } as World, "");
}

/** Health and focus, on the field itself so they are in view while playing. */
function drawHud(ctx: Ctx, w: World, pal: Palette): void {
  const ball = w.ball;
  const max = w.stats.maxHp;
  const bw = 150;
  ctx.fillStyle = pal.line;
  ctx.fillRect(12, 14, bw, 7);
  ctx.fillStyle = ball.hp <= max / 3 ? pal.danger : pal.ok;
  ctx.fillRect(12, 14, bw * Math.max(0, Math.min(1, ball.hp / max)), 7);
  ctx.fillStyle = pal.text;
  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(`${Math.max(0, ball.hp)}/${max}`, 12 + bw + 7, 18);
  // Focus: one pip per charge; the one recharging fills up like a clock.
  const n = w.stats.focusMax;
  const gap = Math.min(15, 150 / n);
  for (let i = 0; i < n; i += 1) {
    const x = WORLD_W - 16 - (n - 1 - i) * gap;
    const fill = Math.max(0, Math.min(1, ball.focus - i));
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, 18, 5, 0, Math.PI * 2);
    ctx.stroke();
    if (fill <= 0) continue;
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = fill >= 1 ? 1 : 0.45;
    ctx.beginPath();
    ctx.moveTo(x, 18);
    ctx.arc(x, 18, 5, -Math.PI / 2, -Math.PI / 2 + fill * Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

export function draw(ctx: Ctx, w: World, pal: Palette, scale: number, opts: DrawOptions): void {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  if (opts.shake > 0) ctx.translate((Math.random() - 0.5) * opts.shake, (Math.random() - 0.5) * opts.shake);
  ctx.lineJoin = "round";

  // The abyss: a toothed edge along the bottom.
  ctx.fillStyle = pal.danger;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  for (let x = 0; x < WORLD_W; x += 16) {
    ctx.moveTo(x, WORLD_H);
    ctx.lineTo(x + 8, WORLD_H - 7);
    ctx.lineTo(x + 16, WORLD_H);
  }
  ctx.fill();
  ctx.globalAlpha = 1;

  // Columns about to be struck: a hatched warning with a countdown bar.
  for (const s of w.strikes) {
    ctx.fillStyle = pal.danger;
    ctx.globalAlpha = 0.12 + 0.2 * (1 - Math.min(1, s.in / 1.2));
    ctx.fillRect(s.x, 0, s.w, WORLD_H);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pal.danger;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.strokeRect(s.x + 1, 1, s.w - 2, WORLD_H - 2);
    ctx.setLineDash([]);
    ctx.fillStyle = pal.danger;
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", s.x + s.w / 2, WORLD_H - 24);
  }

  // Ultra-bouncers: a ring with a dot.
  for (const bump of w.bumpers) {
    ctx.fillStyle = pal.panel;
    ctx.strokeStyle = pal.text;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(bump.x, bump.y, bump.r - 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pal.text;
    ctx.beginPath();
    ctx.arc(bump.x, bump.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const b of w.bricks) {
    // A magnet's reach, faintly.
    if (b.kind === "magnet" || b.boss === "storm") {
      ctx.strokeStyle = pal.text;
      ctx.globalAlpha = 0.12;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 6]);
      ctx.beginPath();
      ctx.arc(b.x + b.w / 2, b.y + b.h / 2, b.boss ? 230 : 150, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    drawBrick(ctx, b, pal, w, b.boss ? opts.bossName(b.boss) : "");
  }

  for (const s of w.shots) {
    if (s.enemy) {
      // Enemy shots: a ring. Yours: a filled dot (sparks: a diamond).
      ctx.strokeStyle = pal.danger;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 4, 0, Math.PI * 2);
      ctx.stroke();
    } else if (s.homing) {
      ctx.fillStyle = pal.warn;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - 4);
      ctx.lineTo(s.x + 4, s.y);
      ctx.lineTo(s.x, s.y + 4);
      ctx.lineTo(s.x - 4, s.y);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = pal.text;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const ball = w.ball;
  if (opts.aim && w.phase === "play") {
    // Where a turn would send the ball; faint and short when there is no focus for it.
    const ready = ball.focus >= 1 || opts.waiting != null;
    const dx = opts.aim.x - ball.x;
    const dy = opts.aim.y - ball.y;
    const d = Math.hypot(dx, dy);
    if (d > BALL_R + 4) {
      const len = ready ? d : Math.min(d, 26);
      ctx.strokeStyle = ready ? pal.accent : pal.muted;
      ctx.globalAlpha = ready ? 0.55 : 0.4;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(ball.x, ball.y);
      ctx.lineTo(ball.x + (dx / d) * len, ball.y + (dy / d) * len);
      ctx.stroke();
      ctx.setLineDash([]);
      if (ready) {
        ctx.beginPath();
        ctx.arc(opts.aim.x, opts.aim.y, 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }
  if (opts.aura > 0) {
    ctx.strokeStyle = pal.warn;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([2, 5]);
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, opts.aura, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
  // Heading: a short tail behind the ball.
  const speed = ballSpeed(w) || 1;
  ctx.strokeStyle = ball.pierce > 0 ? pal.warn : pal.muted;
  ctx.lineWidth = ball.pierce > 0 ? 5 : 3;
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  ctx.moveTo(ball.x, ball.y);
  ctx.lineTo(ball.x - (ball.vx / speed) * 20, ball.y - (ball.vy / speed) * 20);
  ctx.stroke();
  ctx.globalAlpha = ball.invuln > 0 && Math.floor(w.time * 16) % 2 === 0 ? 0.45 : 1;
  ctx.fillStyle = pal.text;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  if (ball.doubleNext) {
    ctx.fillStyle = pal.bg;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  if (ball.shield) {
    ctx.strokeStyle = pal.ok;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R + 5, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawHud(ctx, w, pal);
  if (opts.waiting) {
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const tw = Math.min(WORLD_W - 24, ctx.measureText(opts.waiting).width + 28);
    ctx.fillStyle = pal.panel;
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect((WORLD_W - tw) / 2, 488, tw, 30, 15);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pal.text;
    ctx.fillText(opts.waiting, WORLD_W / 2, 503.5, WORLD_W - 40);
  }
}
