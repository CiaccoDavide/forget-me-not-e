/** Inkbreak (#133): brick-breaker on a canvas, coloured from theme tokens. */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { GameProps } from "../../registry";
import {
  BALL_R,
  BRICK_H,
  BRICK_W,
  PADDLE_H,
  PADDLE_Y,
  POWER_UP_SIZE,
  WORLD_H,
  WORLD_W,
  createStepper,
  createWorld,
  launch,
  paddleWidth,
  type Phase,
  type PowerKind,
  type World,
} from "./physics";
import "./bricks.css";

type Saved = { easy: boolean; bestLevel: number };
type Palette = Record<"bg" | "line" | "text" | "muted" | "accent" | "ok" | "warn" | "danger", string>;

const POWER_GLYPH: Record<PowerKind, string> = { wide: "↔", multi: "⁂", slow: "◷", life: "♥" };

function readSaved(raw: unknown): Saved {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<Saved>;
  const best = Number(s.bestLevel);
  return { easy: s.easy === true, bestLevel: Number.isFinite(best) && best > 0 ? Math.floor(best) : 0 };
}

function readPalette(el: Element): Palette {
  const cs = getComputedStyle(el);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    bg: v("--bg", "#0c0e12"),
    line: v("--line-strong", "#444"),
    text: v("--text", "#eee"),
    muted: v("--muted", "#888"),
    accent: v("--accent", "#8eb4d8"),
    ok: v("--ok", "#7faf96"),
    warn: v("--warn", "#d4b06a"),
    danger: v("--danger", "#c97a7a"),
  };
}

function draw(ctx: CanvasRenderingContext2D, world: World, pal: Palette, scale: number): void {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, WORLD_W, WORLD_H);
  ctx.lineWidth = 1.5;

  for (const b of world.bricks) {
    if (b.hp <= 0) continue;
    if (b.kind === "solid") {
      // Unbreakable: outline with hatching.
      ctx.strokeStyle = pal.muted;
      ctx.strokeRect(b.x + 0.75, b.y + 0.75, BRICK_W - 1.5, BRICK_H - 1.5);
      ctx.beginPath();
      for (let x = b.x - BRICK_H; x < b.x + BRICK_W; x += 7) {
        const x0 = Math.max(b.x, x);
        const x1 = Math.min(b.x + BRICK_W, x + BRICK_H);
        ctx.moveTo(x0, b.y + BRICK_H - (x0 - x));
        ctx.lineTo(x1, b.y + BRICK_H - (x1 - x));
      }
      ctx.stroke();
    } else if (b.kind === "tough") {
      // Two-hit: filled with an inner frame; cracked after the first hit.
      ctx.fillStyle = pal.warn;
      ctx.fillRect(b.x, b.y, BRICK_W, BRICK_H);
      ctx.strokeStyle = pal.bg;
      ctx.strokeRect(b.x + 3.5, b.y + 3.5, BRICK_W - 7, BRICK_H - 7);
      if (b.hp === 1) {
        ctx.beginPath();
        ctx.moveTo(b.x + BRICK_W * 0.3, b.y);
        ctx.lineTo(b.x + BRICK_W * 0.45, b.y + BRICK_H * 0.55);
        ctx.lineTo(b.x + BRICK_W * 0.4, b.y + BRICK_H);
        ctx.moveTo(b.x + BRICK_W * 0.45, b.y + BRICK_H * 0.55);
        ctx.lineTo(b.x + BRICK_W * 0.7, b.y + BRICK_H);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = pal.accent;
      ctx.fillRect(b.x, b.y, BRICK_W, BRICK_H);
    }
  }

  ctx.font = "bold 12px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const p of world.powerUps) {
    ctx.fillStyle = pal.bg;
    ctx.strokeStyle = pal.ok;
    ctx.beginPath();
    ctx.arc(p.x, p.y, POWER_UP_SIZE / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pal.text;
    ctx.fillText(POWER_GLYPH[p.kind], p.x, p.y + 0.5);
  }

  const pw = paddleWidth(world);
  ctx.fillStyle = pal.text;
  ctx.fillRect(world.paddleX - pw / 2, PADDLE_Y, pw, PADDLE_H);

  ctx.fillStyle = pal.text;
  if (world.phase === "serve") {
    ctx.beginPath();
    ctx.arc(world.paddleX, PADDLE_Y - BALL_R - 1, BALL_R, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const b of world.balls) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
  }
}

export default function BricksGame({ paused, stats, saveProgress, reportResult, setStatus }: GameProps) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState<Saved>(() => readSaved(stats.progress));
  const [phase, setPhase] = useState<Phase>("serve");
  const [hud, setHud] = useState({ lives: 3, score: 0, level: 1 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<World | null>(null);
  if (!worldRef.current) {
    worldRef.current = createWorld((Math.random() * 0xffffffff) >>> 0, readSaved(stats.progress).easy);
  }
  const inputRef = useRef({ move: 0, target: null as number | null });
  const keysRef = useRef({ left: false, right: false });
  const paletteRef = useRef<Palette | null>(null);
  const scaleRef = useRef(1);
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const reportedRef = useRef(false);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const world = worldRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !world || !ctx) return;
    if (!paletteRef.current) paletteRef.current = readPalette(canvas);
    draw(ctx, world, paletteRef.current, scaleRef.current);
  }, []);

  // Fit the canvas to the panel at a fixed logical resolution, crisp on HiDPI.
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const fit = () => {
      const cssW = Math.max(200, Math.min(WORLD_W, wrap.clientWidth));
      const dpr = window.devicePixelRatio || 1;
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${(cssW * WORLD_H) / WORLD_W}px`;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(((cssW * WORLD_H) / WORLD_W) * dpr);
      scaleRef.current = canvas.width / WORLD_W;
      redraw();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [redraw]);

  // Recolour when the theme changes (preset, accent, custom CSS).
  useEffect(() => {
    const refresh = () => {
      paletteRef.current = null;
      redraw();
    };
    const mo = new MutationObserver(refresh);
    mo.observe(document.documentElement, { attributes: true });
    if (document.head) mo.observe(document.head, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [redraw]);

  const syncHud = useCallback(() => {
    const world = worldRef.current!;
    setPhase(world.phase);
    setHud((h) =>
      h.lives === world.lives && h.score === world.score && h.level === world.level
        ? h
        : { lives: world.lives, score: world.score, level: world.level },
    );
    if (world.phase === "over" && !reportedRef.current) {
      reportedRef.current = true;
      const cur = savedRef.current;
      const next = { ...cur, bestLevel: Math.max(cur.bestLevel, world.level) };
      savedRef.current = next;
      setSaved(next);
      reportResult({ won: world.level > 1, score: world.score });
      // reportResult clears progress; keep the settings and furthest level.
      saveProgress(next);
    }
  }, [reportResult, saveProgress]);

  // Simulation loop: stops entirely while paused or when the game is over.
  useEffect(() => {
    if (paused || phase === "over") return;
    const world = worldRef.current!;
    const advance = createStepper();
    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const keys = keysRef.current;
      inputRef.current.move = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      advance(world, (now - last) / 1000, inputRef.current);
      last = now;
      redraw();
      syncHud();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [paused, phase, redraw, syncHud]);

  useEffect(() => {
    setStatus(
      t("relax.bricks.status", { lives: hud.lives, score: hud.score, level: hud.level }),
    );
  }, [hud, setStatus, t]);

  const doLaunch = useCallback(() => {
    if (paused) return;
    launch(worldRef.current!);
    syncHud();
    redraw();
  }, [paused, redraw, syncHud]);

  const restart = useCallback(() => {
    worldRef.current = createWorld((Math.random() * 0xffffffff) >>> 0, savedRef.current.easy);
    reportedRef.current = false;
    syncHud();
    redraw();
  }, [redraw, syncHud]);

  useEffect(() => {
    const set = (e: KeyboardEvent, down: boolean) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const k = e.key.toLowerCase();
      if (k === "arrowleft" || k === "a") {
        keysRef.current.left = down;
        // Keys take over from a parked pointer.
        if (down) inputRef.current.target = null;
        e.preventDefault();
      } else if (k === "arrowright" || k === "d") {
        keysRef.current.right = down;
        if (down) inputRef.current.target = null;
        e.preventDefault();
      } else if (down && k === " " && !(target instanceof HTMLButtonElement)) {
        e.preventDefault();
        doLaunch();
      }
    };
    const down = (e: KeyboardEvent) => set(e, true);
    const up = (e: KeyboardEvent) => set(e, false);
    const blur = () => {
      keysRef.current.left = false;
      keysRef.current.right = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [doLaunch]);

  const pointerTo = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    inputRef.current.target = ((e.clientX - rect.left) / rect.width) * WORLD_W;
  };

  const message =
    phase === "serve"
      ? t("relax.bricks.serve")
      : phase === "cleared"
        ? t("relax.bricks.cleared", { level: hud.level })
        : phase === "over"
          ? t("relax.bricks.over", { score: hud.score })
          : " ";

  return (
    <div className="bb" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className="bb-canvas"
        role="img"
        aria-label={t("relax.bricks.canvasLabel")}
        onPointerMove={pointerTo}
        onPointerDown={(e) => {
          pointerTo(e);
          if (phase === "serve" || phase === "cleared") doLaunch();
        }}
      />
      <p className="bb-message" role="status" aria-live="polite">
        {message}
      </p>
      <div className="bb-actions">
        {phase === "serve" || phase === "cleared" ? (
          <button type="button" className="btn btn-primary" onClick={doLaunch}>
            {phase === "cleared" ? t("relax.bricks.nextLevel") : t("relax.bricks.launch")}
          </button>
        ) : null}
        {phase === "over" ? (
          <button type="button" className="btn btn-primary" onClick={restart}>
            {t("relax.bricks.playAgain")}
          </button>
        ) : null}
        <label className="sync-check bb-opt">
          <input
            type="checkbox"
            checked={saved.easy}
            onChange={(e) => {
              const next = { ...savedRef.current, easy: e.target.checked };
              savedRef.current = next;
              setSaved(next);
              saveProgress(next);
              worldRef.current!.easy = next.easy;
            }}
          />
          <span>{t("relax.bricks.slowerBall")}</span>
        </label>
      </div>
      <p className="muted bb-foot">
        {saved.bestLevel > 0 ? t("relax.bricks.bestLevel", { level: saved.bestLevel }) : " "}
      </p>
    </div>
  );
}
