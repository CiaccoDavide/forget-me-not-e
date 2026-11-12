/**
 * Inkdelve (#179): draws a run on a canvas with small vector sprites —
 * every enemy has its own silhouette, every tile and state its own mark,
 * so nothing depends on colour alone. Colours come from the theme tokens.
 */
import { ENEMIES, type EnemyKind, type Item } from "./content";
import { threats, type Enemy, type Run, type Status } from "./engine";
import { CELLS, DIRS, H, W, xOf, yOf } from "./grid";

export const CELL = 36;
export const VIEW_W = W * CELL;
export const VIEW_H = H * CELL;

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

/** Where things are drawn right now (cell units), which may be mid-step. */
export type Motion = {
  /** Entity id (0 = player) → interpolated cell position. */
  at: (id: number, pos: number) => { x: number; y: number };
  /** 0..1 flash strength for a cell that was just hit. */
  flash: (pos: number) => number;
  time: number;
};

export const STILL: Motion = {
  at: (_id, pos) => ({ x: xOf(pos), y: yOf(pos) }),
  flash: () => 0,
  time: 0,
};

type Ctx = CanvasRenderingContext2D;

function tile(ctx: Ctx, run: Run, i: number, pal: Palette, time: number): void {
  const x = xOf(i) * CELL;
  const y = yOf(i) * CELL;
  const t = run.tiles[i];
  if (t === "wall") {
    ctx.fillStyle = pal.line;
    ctx.fillRect(x, y, CELL, CELL);
    ctx.strokeStyle = pal.bg;
    ctx.lineWidth = 1.5;
    // Brick courses.
    ctx.beginPath();
    ctx.moveTo(x, y + CELL / 2);
    ctx.lineTo(x + CELL, y + CELL / 2);
    ctx.moveTo(x + CELL / 2, y);
    ctx.lineTo(x + CELL / 2, y + CELL / 2);
    ctx.moveTo(x + CELL / 4, y + CELL / 2);
    ctx.lineTo(x + CELL / 4, y + CELL);
    ctx.moveTo(x + (CELL * 3) / 4, y + CELL / 2);
    ctx.lineTo(x + (CELL * 3) / 4, y + CELL);
    ctx.moveTo(x, y + 0.5);
    ctx.lineTo(x + CELL, y + 0.5);
    ctx.stroke();
    return;
  }
  ctx.fillStyle = pal.panel;
  ctx.fillRect(x, y, CELL, CELL);
  ctx.strokeStyle = pal.line;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1);
  ctx.globalAlpha = 1;
  const cx = x + CELL / 2;
  const cy = y + CELL / 2;
  switch (t) {
    case "water": {
      ctx.fillStyle = pal.accent;
      ctx.globalAlpha = 0.22;
      ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 1.5;
      const drift = Math.sin(time * 1.5 + i) * 2;
      ctx.beginPath();
      for (const wy of [cy - 7, cy + 5]) {
        ctx.moveTo(x + 6 + drift, wy);
        ctx.quadraticCurveTo(x + 12 + drift, wy - 4, x + 18 + drift, wy);
        ctx.quadraticCurveTo(x + 24 + drift, wy + 4, x + 30 + drift, wy);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      break;
    }
    case "grass": {
      ctx.strokeStyle = pal.ok;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const gx of [8, 14, 20, 26]) {
        ctx.moveTo(x + gx, y + CELL - 5);
        ctx.quadraticCurveTo(x + gx - 2, y + 14, x + gx + (gx % 3) - 1, y + 7 + (gx % 5));
      }
      ctx.stroke();
      break;
    }
    case "pit": {
      ctx.fillStyle = "#000";
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.ellipse(cx, cy, CELL / 2 - 4, CELL / 2 - 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = pal.muted;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      break;
    }
    case "brazier": {
      ctx.fillStyle = pal.muted;
      ctx.fillRect(cx - 9, cy + 4, 18, 5);
      ctx.fillRect(cx - 2, cy + 9, 4, 6);
      ctx.fillStyle = pal.warn;
      const flick = Math.sin(time * 6 + i) * 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy + 4);
      ctx.quadraticCurveTo(cx - 8, cy - 6, cx + flick, cy - 13);
      ctx.quadraticCurveTo(cx + 8, cy - 6, cx + 7, cy + 4);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "crumble": {
      ctx.strokeStyle = pal.muted;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 5, y + 9);
      ctx.lineTo(x + 15, y + 16);
      ctx.lineTo(x + 12, y + 27);
      ctx.moveTo(x + 15, y + 16);
      ctx.lineTo(x + 27, y + 12);
      ctx.moveTo(x + 22, y + 24);
      ctx.lineTo(x + 30, y + 29);
      ctx.stroke();
      break;
    }
    case "exit": {
      // Stairs down; barred while a boss still lives.
      ctx.strokeStyle = run.exitOpen ? pal.ok : pal.muted;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let s = 0; s < 4; s += 1) {
        ctx.moveTo(x + 7 + s * 3, y + 9 + s * 6);
        ctx.lineTo(x + CELL - 7, y + 9 + s * 6);
      }
      ctx.stroke();
      if (!run.exitOpen) {
        ctx.strokeStyle = pal.danger;
        ctx.beginPath();
        for (const bx of [11, 18, 25]) {
          ctx.moveTo(x + bx, y + 5);
          ctx.lineTo(x + bx, y + CELL - 5);
        }
        ctx.stroke();
      }
      break;
    }
    case "shop": {
      // A stall: awning and a coin.
      ctx.strokeStyle = pal.warn;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 6, y + 14);
      ctx.lineTo(x + 10, y + 7);
      ctx.lineTo(x + CELL - 10, y + 7);
      ctx.lineTo(x + CELL - 6, y + 14);
      ctx.closePath();
      ctx.moveTo(x + 9, y + 14);
      ctx.lineTo(x + 9, y + 29);
      ctx.moveTo(x + CELL - 9, y + 14);
      ctx.lineTo(x + CELL - 9, y + 29);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy + 5, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case "shrine": {
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, y + 5);
      ctx.lineTo(cx + 8, cy);
      ctx.lineTo(cx, y + CELL - 9);
      ctx.lineTo(cx - 8, cy);
      ctx.closePath();
      ctx.moveTo(cx - 10, y + CELL - 5);
      ctx.lineTo(cx + 10, y + CELL - 5);
      ctx.stroke();
      break;
    }
    default:
      break;
  }
}

function itemIcon(ctx: Ctx, item: Item, cx: number, cy: number, pal: Palette): void {
  ctx.strokeStyle = pal.accent;
  ctx.fillStyle = pal.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (item.slot === "weapon") {
    ctx.moveTo(cx - 8, cy + 8);
    ctx.lineTo(cx + 8, cy - 8);
    ctx.moveTo(cx - 7, cy + 2);
    ctx.lineTo(cx - 2, cy + 7);
    ctx.stroke();
  } else if (item.slot === "armour") {
    ctx.moveTo(cx - 8, cy - 8);
    ctx.lineTo(cx + 8, cy - 8);
    ctx.lineTo(cx + 8, cy + 1);
    ctx.quadraticCurveTo(cx + 6, cy + 8, cx, cy + 10);
    ctx.quadraticCurveTo(cx - 6, cy + 8, cx - 8, cy + 1);
    ctx.closePath();
    ctx.stroke();
  } else if (item.slot === "charm") {
    ctx.arc(cx, cy + 2, 6, 0, Math.PI * 2);
    ctx.moveTo(cx, cy - 4);
    ctx.lineTo(cx, cy - 10);
    ctx.stroke();
  } else {
    // A flask.
    ctx.moveTo(cx - 3, cy - 9);
    ctx.lineTo(cx + 3, cy - 9);
    ctx.moveTo(cx - 2, cy - 9);
    ctx.lineTo(cx - 2, cy - 3);
    ctx.lineTo(cx - 8, cy + 8);
    ctx.lineTo(cx + 8, cy + 8);
    ctx.lineTo(cx + 2, cy - 3);
    ctx.lineTo(cx + 2, cy - 9);
    ctx.stroke();
    ctx.globalAlpha = 0.5;
    ctx.fillRect(cx - 5, cy + 3, 10, 4);
    ctx.globalAlpha = 1;
  }
}

function chest(ctx: Ctx, cx: number, cy: number, pal: Palette): void {
  ctx.fillStyle = pal.warn;
  ctx.fillRect(cx - 11, cy - 6, 22, 15);
  ctx.fillStyle = pal.bg;
  ctx.fillRect(cx - 11, cy - 1, 22, 2);
  ctx.fillRect(cx - 2, cy - 3, 4, 6);
}

/** One enemy, centred on (0, 0) in a cell-sized box. */
function sprite(ctx: Ctx, kind: EnemyKind, e: Enemy | null, pal: Palette, time: number): void {
  const body = pal.danger;
  const dark = pal.bg;
  ctx.fillStyle = body;
  ctx.strokeStyle = body;
  ctx.lineWidth = 2;
  const eye = (ex: number, ey: number, r = 2) => {
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(ex, ey, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = body;
  };
  switch (kind) {
    case "husk": {
      // Hunched, round-shouldered figure.
      ctx.beginPath();
      ctx.moveTo(-9, 13);
      ctx.lineTo(-9, -2);
      ctx.quadraticCurveTo(-9, -13, 0, -13);
      ctx.quadraticCurveTo(9, -13, 9, -2);
      ctx.lineTo(9, 13);
      ctx.lineTo(4, 9);
      ctx.lineTo(0, 13);
      ctx.lineTo(-4, 9);
      ctx.closePath();
      ctx.fill();
      eye(-4, -4);
      eye(4, -4);
      break;
    }
    case "swarmer": {
      // Small body with two wings.
      const flap = Math.sin(time * 14) * 2;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(5, 0);
      ctx.lineTo(0, 7);
      ctx.lineTo(-5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-4, -1);
      ctx.lineTo(-13, -7 + flap);
      ctx.lineTo(-9, 3);
      ctx.closePath();
      ctx.moveTo(4, -1);
      ctx.lineTo(13, -7 + flap);
      ctx.lineTo(9, 3);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "slime": {
      const s = e?.small ? 0.7 : 1;
      const squish = 1 + Math.sin(time * 3) * 0.04;
      ctx.beginPath();
      ctx.moveTo(-12 * s, 11);
      ctx.quadraticCurveTo(-13 * s, -10 * s * squish, 0, -11 * s * squish);
      ctx.quadraticCurveTo(13 * s, -10 * s * squish, 12 * s, 11);
      ctx.closePath();
      ctx.fill();
      eye(-4 * s, 1, 1.8);
      eye(4 * s, 1, 1.8);
      break;
    }
    case "archer": {
      // Slim figure with a drawn bow.
      ctx.beginPath();
      ctx.arc(-2, -10, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6, 13);
      ctx.lineTo(-2, -6);
      ctx.lineTo(2, 13);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(4, 0, 11, -Math.PI / 2.4, Math.PI / 2.4);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(7, -10);
      ctx.lineTo(7, 10);
      ctx.stroke();
      break;
    }
    case "charger": {
      // A horned wedge.
      ctx.beginPath();
      ctx.moveTo(-12, 10);
      ctx.lineTo(-12, -4);
      ctx.lineTo(2, -10);
      ctx.lineTo(13, 0);
      ctx.lineTo(2, 10);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(2, -10);
      ctx.lineTo(9, -15);
      ctx.moveTo(-4, -8);
      ctx.lineTo(1, -15);
      ctx.stroke();
      eye(5, -1);
      break;
    }
    case "bomber": {
      ctx.beginPath();
      ctx.arc(0, 3, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(4, -6);
      ctx.quadraticCurveTo(8, -12, 4, -15);
      ctx.stroke();
      ctx.fillStyle = pal.warn;
      ctx.beginPath();
      ctx.arc(4, -15, 2 + Math.abs(Math.sin(time * 9)) * 1.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "shield": {
      // Stocky figure behind a tall plate (drawn on the side it faces).
      ctx.beginPath();
      ctx.arc(0, -9, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-7, -4, 14, 17);
      const d = DIRS[e?.facing ?? 2]!;
      ctx.fillStyle = pal.text;
      if (d[0] !== 0) ctx.fillRect(d[0] * 11 - 2.5, -11, 5, 24);
      else ctx.fillRect(-12, d[1] * 12 - 2.5, 24, 5);
      break;
    }
    case "healer": {
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dark;
      ctx.fillRect(-2, -7, 4, 14);
      ctx.fillRect(-7, -2, 14, 4);
      break;
    }
    case "burrower": {
      // A mound with claws.
      ctx.beginPath();
      ctx.moveTo(-13, 11);
      ctx.quadraticCurveTo(0, -12, 13, 11);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      for (const cx of [-8, 0, 8]) {
        ctx.moveTo(cx, -1 - Math.abs(cx) * -0.5);
        ctx.lineTo(cx + (cx === 0 ? 0 : Math.sign(cx) * 2), -12 + Math.abs(cx) * 0.6);
      }
      ctx.stroke();
      break;
    }
    case "sentry": {
      // A squat tower with one eye.
      ctx.beginPath();
      ctx.moveTo(-6, -13);
      ctx.lineTo(6, -13);
      ctx.lineTo(12, -5);
      ctx.lineTo(10, 13);
      ctx.lineTo(-10, 13);
      ctx.lineTo(-12, -5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = pal.text;
      ctx.beginPath();
      ctx.arc(0, -2, 5, 0, Math.PI * 2);
      ctx.fill();
      eye(0, -2, 2.2);
      break;
    }
    case "mimic": {
      ctx.fillRect(-11, -6, 22, 15);
      ctx.fillStyle = dark;
      ctx.beginPath();
      for (let tx = -9; tx < 9; tx += 6) {
        ctx.moveTo(tx, -1);
        ctx.lineTo(tx + 3, 5);
        ctx.lineTo(tx + 6, -1);
      }
      ctx.fill();
      ctx.fillStyle = body;
      eye(-5, -9, 2.4);
      eye(5, -9, 2.4);
      break;
    }
    case "tide": {
      // A crowned wave.
      ctx.beginPath();
      ctx.moveTo(-15, 14);
      ctx.quadraticCurveTo(-17, -4, -7, -8);
      ctx.quadraticCurveTo(-2, -16, 6, -13);
      ctx.quadraticCurveTo(16, -9, 12, 0);
      ctx.quadraticCurveTo(6, -4, 3, 2);
      ctx.quadraticCurveTo(12, 6, 15, 14);
      ctx.closePath();
      ctx.fill();
      eye(-4, -1, 2.5);
      ctx.strokeStyle = pal.warn;
      ctx.beginPath();
      ctx.moveTo(-8, -13);
      ctx.lineTo(-6, -17);
      ctx.lineTo(-2, -14);
      ctx.lineTo(2, -18);
      ctx.lineTo(5, -14);
      ctx.stroke();
      break;
    }
    case "brood": {
      // A many-legged mother.
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      for (const side of [-1, 1]) {
        for (const ly of [-5, 0, 5]) {
          ctx.moveTo(side * 9, ly);
          ctx.lineTo(side * 15, ly - 5);
          ctx.lineTo(side * 17, ly + 4);
        }
      }
      ctx.stroke();
      eye(-4, -2, 2);
      eye(4, -2, 2);
      eye(0, 3, 1.6);
      break;
    }
  }
}

function hero(ctx: Ctx, facing: number, pal: Palette): void {
  // Hooded figure; a short blade on the side it faces.
  ctx.fillStyle = pal.text;
  ctx.beginPath();
  ctx.arc(0, -8, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-9, 13);
  ctx.lineTo(-5, -4);
  ctx.lineTo(5, -4);
  ctx.lineTo(9, 13);
  ctx.closePath();
  ctx.fill();
  const d = DIRS[facing]!;
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(d[0] * 6, 2 + d[1] * 4);
  ctx.lineTo(d[0] * 15, 2 + d[1] * 13);
  ctx.stroke();
}

/** Small marks above an entity, one shape per status. */
function statusPips(ctx: Ctx, st: Status, cx: number, top: number, pal: Palette): void {
  const active = (["burning", "chilled", "stunned", "shielded", "poisoned"] as const).filter((k) => st[k] > 0);
  let x = cx - (active.length - 1) * 4;
  ctx.lineWidth = 1.5;
  for (const k of active) {
    ctx.beginPath();
    if (k === "burning") {
      ctx.fillStyle = pal.warn;
      ctx.moveTo(x - 3, top + 3);
      ctx.lineTo(x, top - 4);
      ctx.lineTo(x + 3, top + 3);
      ctx.closePath();
      ctx.fill();
    } else if (k === "chilled") {
      ctx.strokeStyle = pal.accent;
      ctx.moveTo(x - 3, top);
      ctx.lineTo(x + 3, top);
      ctx.moveTo(x, top - 3);
      ctx.lineTo(x, top + 3);
      ctx.moveTo(x - 2, top - 2);
      ctx.lineTo(x + 2, top + 2);
      ctx.stroke();
    } else if (k === "stunned") {
      ctx.strokeStyle = pal.text;
      ctx.arc(x, top, 3, 0, Math.PI * 1.5);
      ctx.stroke();
    } else if (k === "shielded") {
      ctx.strokeStyle = pal.ok;
      ctx.arc(x, top + 1, 3.5, Math.PI, 0);
      ctx.stroke();
    } else {
      ctx.fillStyle = pal.ok;
      ctx.arc(x, top + 1, 2.5, 0, Math.PI * 2);
      ctx.moveTo(x - 2.5, top + 1);
      ctx.lineTo(x, top - 4);
      ctx.lineTo(x + 2.5, top + 1);
      ctx.fill();
    }
    x += 8;
  }
}

export function draw(ctx: Ctx, run: Run, pal: Palette, scale: number, motion: Motion = STILL): void {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  for (let i = 0; i < CELLS; i += 1) {
    if (!run.seen[i]) continue;
    tile(ctx, run, i, pal, motion.time);
    // What you can see right now is lit; the rest is remembered.
    if (run.visible[i] && run.tiles[i] !== "wall") {
      ctx.fillStyle = pal.text;
      ctx.globalAlpha = 0.07;
      ctx.fillRect(xOf(i) * CELL, yOf(i) * CELL, CELL, CELL);
      ctx.globalAlpha = 1;
    }
  }

  // Intent: cells that will be hit. Brackets + "!" for the coming turn,
  // a dashed frame with the count for later ones.
  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const [cell, when] of threats(run)) {
    if (!run.visible[cell]) continue;
    const x = xOf(cell) * CELL;
    const y = yOf(cell) * CELL;
    ctx.strokeStyle = pal.danger;
    ctx.fillStyle = pal.danger;
    ctx.lineWidth = 2;
    if (when <= 1) {
      ctx.globalAlpha = 0.16;
      ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
      ctx.globalAlpha = 1;
      const c = 7;
      ctx.beginPath();
      for (const [ox, oy, sx, sy] of [
        [3, 3, 1, 1],
        [CELL - 3, 3, -1, 1],
        [3, CELL - 3, 1, -1],
        [CELL - 3, CELL - 3, -1, -1],
      ] as const) {
        ctx.moveTo(x + ox + sx * c, y + oy);
        ctx.lineTo(x + ox, y + oy);
        ctx.lineTo(x + ox, y + oy + sy * c);
      }
      ctx.stroke();
      ctx.fillText("!", x + CELL - 8, y + 9);
    } else {
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(x + 3, y + 3, CELL - 6, CELL - 6);
      ctx.setLineDash([]);
      ctx.fillText(String(when), x + CELL - 8, y + 9);
    }
  }

  for (const l of run.loot) {
    if (run.seen[l.pos]) itemIcon(ctx, l.item, xOf(l.pos) * CELL + CELL / 2, yOf(l.pos) * CELL + CELL / 2, pal);
  }
  for (const c of run.chests) {
    if (run.seen[c.pos]) chest(ctx, xOf(c.pos) * CELL + CELL / 2, yOf(c.pos) * CELL + CELL / 2 + 1, pal);
  }

  for (const e of run.enemies) {
    if (!run.visible[e.pos]) continue;
    const p = motion.at(e.id, e.pos);
    const cx = p.x * CELL + CELL / 2;
    const cy = p.y * CELL + CELL / 2;
    const boss = ENEMIES[e.kind].boss === true;
    ctx.save();
    ctx.translate(cx, cy + 1);
    if (boss) ctx.scale(1.18, 1.18);
    sprite(ctx, e.kind, e, pal, motion.time);
    ctx.restore();
    const flash = motion.flash(e.pos);
    if (flash > 0) {
      ctx.globalAlpha = flash * 0.7;
      ctx.fillStyle = pal.text;
      ctx.beginPath();
      ctx.arc(cx, cy, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Health pips once it is hurt (bosses always).
    if (e.hp < e.maxHp || boss) {
      const w = boss ? 30 : 22;
      ctx.fillStyle = pal.line;
      ctx.fillRect(cx - w / 2, cy + 14, w, 3);
      ctx.fillStyle = pal.danger;
      ctx.fillRect(cx - w / 2, cy + 14, (w * Math.max(0, e.hp)) / e.maxHp, 3);
    }
    statusPips(ctx, e.st, cx, cy - 16, pal);
    ctx.fillStyle = pal.warn;
    ctx.strokeStyle = pal.warn;
    if (e.elite) {
      // Elite: a chevron above.
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 13, cy - 11);
      ctx.lineTo(cx - 9, cy - 15);
      ctx.lineTo(cx - 5, cy - 11);
      ctx.stroke();
    }
    if (!e.alert) {
      ctx.fillStyle = pal.muted;
      ctx.fillText("z", cx + 12, cy - 12);
    }
    if (e.kind === "bomber" && e.plan) {
      ctx.fillStyle = pal.bg;
      ctx.fillText(String(e.plan.in), cx, cy + 4);
    }
  }

  const me = motion.at(0, run.player.pos);
  const px = me.x * CELL + CELL / 2;
  const py = me.y * CELL + CELL / 2;
  ctx.save();
  ctx.translate(px, py + 1);
  hero(ctx, run.player.facing, pal);
  ctx.restore();
  const hurt = motion.flash(run.player.pos);
  if (hurt > 0) {
    ctx.globalAlpha = hurt * 0.6;
    ctx.fillStyle = pal.danger;
    ctx.beginPath();
    ctx.arc(px, py, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  statusPips(ctx, run.player.st, px, py - 17, pal);

  // Fog: remembered cells that are out of sight are dimmed.
  ctx.fillStyle = pal.bg;
  ctx.globalAlpha = 0.6;
  for (let i = 0; i < CELLS; i += 1) {
    if (run.seen[i] && !run.visible[i]) ctx.fillRect(xOf(i) * CELL, yOf(i) * CELL, CELL, CELL);
  }
  ctx.globalAlpha = 1;
}
