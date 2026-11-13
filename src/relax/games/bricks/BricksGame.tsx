/**
 * Inkbreak (#133, #151): brick-breaker on a canvas, coloured from theme
 * tokens, over a faint liquid background that reacts to play.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { GameProps } from "../../registry";
import { createFx, fxConsume, fxStep, type Fx } from "./effects";
import { createFluid, type Fluid, type Rgb } from "../../fluid";
import {
  NEGATIVE_POWERS,
  PADDLE_Y,
  TIMED_POWERS,
  WORLD_H,
  WORLD_W,
  createStepper,
  createWorld,
  drainEvents,
  launch,
  scoreMultiplier,
  type GameEvent,
  type Phase,
  type PowerKind,
  type World,
} from "./physics";
import { POWER_GLYPH, brickColorKey, draw, readPalette, type Palette } from "./render";
import "./bricks.css";

type Saved = { easy: boolean; bestLevel: number; effects: boolean };
type Hud = { lives: number; score: number; level: number; mult: number; held: boolean; active: string };

function readSaved(raw: unknown): Saved {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<Saved>;
  const best = Number(s.bestLevel);
  return {
    easy: s.easy === true,
    bestLevel: Number.isFinite(best) && best > 0 ? Math.floor(best) : 0,
    effects: s.effects !== false,
  };
}

/** "wide:9|bomb:2|shield" — what is active, with seconds or charges. */
function activeKey(world: World): string {
  const parts: string[] = [];
  for (const k of TIMED_POWERS) {
    if (world.timers[k] > 0) parts.push(`${k}:${Math.ceil(world.timers[k])}`);
  }
  if (world.bombs > 0) parts.push(`bomb:${world.bombs}`);
  if (world.shield) parts.push("shield");
  return parts.join("|");
}

const usePrefersReducedMotion = (): boolean => {
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true,
  );
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
};

const fx01 = (v: number) => Math.max(0.02, Math.min(0.98, v));
/** World px/s → liquid grid cells/s (the grid is 96 cells across 480 px). */
const CELLS = 96 / WORLD_W;

/** Turn what just happened in the game into pushes on the liquid. */
function stirFluid(
  fluid: Fluid,
  world: World,
  events: readonly GameEvent[],
  pal: Palette,
  paddleDx: number,
  dt: number,
): void {
  const { rgb } = pal;
  for (const b of world.balls) {
    if (b.stuck != null) continue;
    fluid.splat(fx01(b.x / WORLD_W), fx01(b.y / WORLD_H), b.vx * CELLS * 0.3, b.vy * CELLS * 0.3, rgb.text, 0.03, 0.022);
  }
  if (Math.abs(paddleDx) > 0.5 && dt > 0) {
    const v = Math.max(-900, Math.min(900, paddleDx / dt));
    fluid.splat(fx01(world.paddleX / WORLD_W), PADDLE_Y / WORLD_H, v * CELLS * 0.25, 0, rgb.muted, 0.02, 0.05);
  }
  for (const e of events) {
    switch (e.type) {
      case "bounce":
        fluid.burst(fx01(e.x / WORLD_W), fx01(e.y / WORLD_H), e.surface === "wall" ? 14 : 26, rgb.text, 0.05, 0.035);
        break;
      case "brickHit":
        fluid.burst(e.x / WORLD_W, e.y / WORLD_H, 22, rgb[brickColorKey(e.kind)], 0.3, 0.04);
        break;
      case "brickBroken":
        // Bigger splash as the combo grows.
        fluid.burst(
          e.x / WORLD_W,
          e.y / WORLD_H,
          48 + Math.min(40, e.combo * 4),
          rgb[brickColorKey(e.kind)],
          0.85,
          0.06 + Math.min(0.03, e.combo * 0.003),
        );
        break;
      case "explosion":
        fluid.burst(e.x / WORLD_W, e.y / WORLD_H, 150, rgb.danger, 1.1, 0.13);
        break;
      case "powerCollected":
        fluid.burst(
          fx01(e.x / WORLD_W),
          PADDLE_Y / WORLD_H,
          60,
          NEGATIVE_POWERS.includes(e.kind) ? rgb.danger : rgb.ok,
          0.9,
          0.08,
        );
        break;
      case "shot":
        fluid.splat(fx01(e.x / WORLD_W), PADDLE_Y / WORLD_H, 0, -50, rgb.text, 0.04, 0.05);
        break;
      case "levelCleared":
        // One big wave through the whole field, in every brick colour.
        fluid.burst(0.5, 0.4, 230, rgb.accent, 1.2, 0.34);
        fluid.burst(0.2, 0.25, 90, rgb.warn, 0.9, 0.16);
        fluid.burst(0.8, 0.25, 90, rgb.ok, 0.9, 0.16);
        break;
      case "lifeLost":
        fluid.drain(0.9);
        for (let i = 1; i < 6; i += 1) fluid.splat(i / 6, 0.8, 0, 120, rgb.muted, 0, 0.12);
        break;
      default:
        break;
    }
  }
}

export default function BricksGame({ paused, stats, saveProgress, reportResult, setStatus }: GameProps) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState<Saved>(() => readSaved(stats.progress));
  const [phase, setPhase] = useState<Phase>("serve");
  const [hud, setHud] = useState<Hud>({ lives: 3, score: 0, level: 1, mult: 1, held: false, active: "" });
  const reducedMotion = usePrefersReducedMotion();
  const effectsOn = saved.effects && !reducedMotion;
  const [fluidOn, setFluidOn] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bgRef = useRef<HTMLCanvasElement>(null);
  const fluidRef = useRef<Fluid | null>(null);
  const fxRef = useRef<Fx>(createFx());
  const effectsRef = useRef(effectsOn);
  effectsRef.current = effectsOn;
  const timeRef = useRef(0);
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
    draw(ctx, world, paletteRef.current, scaleRef.current, fxRef.current, {
      effects: effectsRef.current,
      time: timeRef.current,
    });
    const fluid = fluidRef.current;
    if (fluid && !fluid.isLost()) {
      const { rgb } = paletteRef.current;
      fluid.render(rgb.bg, rgb.text, 0.42);
    }
  }, []);

  // Liquid background: only with effects on and WebGL2 available; any
  // failure (no context, context lost, too slow) falls back to flat.
  useEffect(() => {
    const canvas = bgRef.current;
    if (!effectsOn || !canvas) return;
    const fluid = createFluid(canvas);
    if (!fluid) return;
    fluidRef.current = fluid;
    setFluidOn(true);
    return () => {
      fluidRef.current = null;
      fluid.dispose();
      setFluidOn(false);
    };
  }, [effectsOn]);

  useEffect(() => {
    if (!effectsOn) fxRef.current = createFx();
    redraw();
  }, [effectsOn, redraw]);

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
      const bg = bgRef.current;
      if (bg) {
        // The liquid is soft by nature: one device pixel per CSS pixel is plenty.
        bg.width = Math.round(cssW);
        bg.height = Math.round((cssW * WORLD_H) / WORLD_W);
      }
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
    const mult = scoreMultiplier(world);
    const held = world.phase === "play" && world.balls.some((b) => b.stuck != null);
    const active = activeKey(world);
    setHud((h) =>
      h.lives === world.lives &&
      h.score === world.score &&
      h.level === world.level &&
      h.mult === mult &&
      h.held === held &&
      h.active === active
        ? h
        : { lives: world.lives, score: world.score, level: world.level, mult, held, active },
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

  // Simulation loop: stops entirely while paused, and shortly after the
  // game is over (once the last effects have settled).
  useEffect(() => {
    if (paused) return;
    const advance = createStepper();
    let last = performance.now();
    let raf = 0;
    let overFor = 0;
    let slowFrames = 0;
    let frames = 0;
    let ambientIn = 0.4;
    let lastPaddle = worldRef.current!.paddleX;
    const frame = (now: number) => {
      const world = worldRef.current!;
      const elapsed = Math.max(0, (now - last) / 1000);
      const dt = Math.min(0.05, elapsed);
      last = now;
      timeRef.current += dt;
      const keys = keysRef.current;
      inputRef.current.move = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      advance(world, elapsed, inputRef.current);
      const events = drainEvents(world);
      if (effectsRef.current) {
        const fx = fxRef.current;
        fxConsume(fx, events);
        fxStep(fx, dt);
        const fluid = fluidRef.current;
        const pal = paletteRef.current;
        if (fluid && pal) {
          if (fluid.isLost()) {
            fluidRef.current = null;
            setFluidOn(false);
          } else {
            stirFluid(fluid, world, events, pal, world.paddleX - lastPaddle, dt);
            // A slow stir now and then, so the liquid is never dead still.
            ambientIn -= dt;
            if (ambientIn <= 0) {
              ambientIn = 1.1 + Math.random() * 1.2;
              const a = Math.random() * Math.PI * 2;
              const tint: Rgb = Math.random() < 0.5 ? pal.rgb.accent : pal.rgb.muted;
              fluid.splat(0.1 + Math.random() * 0.8, 0.1 + Math.random() * 0.8, Math.cos(a) * 34, Math.sin(a) * 34, tint, 0.3, 0.1);
            }
            fluid.step(dt);
            // Adaptive quality: halve the grid if frames run long, then give up.
            frames += 1;
            if (elapsed > 0.024) slowFrames += 1;
            if (frames >= 120) {
              if (slowFrames > 48 && !fluid.degrade()) {
                fluidRef.current = null;
                fluid.dispose();
                setFluidOn(false);
              }
              frames = 0;
              slowFrames = 0;
            }
          }
        }
      }
      lastPaddle = world.paddleX;
      redraw();
      syncHud();
      if (world.phase === "over") {
        overFor += dt;
        if (overFor > 1.8) return;
      } else {
        overFor = 0;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [paused, phase, redraw, syncHud]);

  useEffect(() => {
    setStatus(
      t("relax.bricks.status", { lives: hud.lives, score: hud.score, level: hud.level }) +
        (hud.mult > 1 ? ` · ${t("relax.bricks.combo", { mult: hud.mult })}` : ""),
    );
  }, [hud.lives, hud.score, hud.level, hud.mult, setStatus, t]);

  const doLaunch = useCallback(() => {
    if (paused) return;
    launch(worldRef.current!);
    syncHud();
    redraw();
  }, [paused, redraw, syncHud]);

  const restart = useCallback(() => {
    worldRef.current = createWorld((Math.random() * 0xffffffff) >>> 0, savedRef.current.easy);
    reportedRef.current = false;
    fxRef.current = createFx();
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
      : hud.held
        ? t("relax.bricks.release")
      : phase === "cleared"
        ? t("relax.bricks.cleared", { level: hud.level })
        : phase === "over"
          ? t("relax.bricks.over", { score: hud.score })
          : " ";

  const active = hud.active
    ? hud.active.split("|").map((part) => {
        const [kind, n] = part.split(":") as [PowerKind, string | undefined];
        return { kind, n, bad: NEGATIVE_POWERS.includes(kind) };
      })
    : [];
  const savePrefs = (next: Saved) => {
    savedRef.current = next;
    setSaved(next);
    saveProgress(next);
  };

  return (
    <div className="bb" ref={wrapRef}>
      <div className="bb-field" data-fluid={fluidOn || undefined}>
        <canvas ref={bgRef} className="bb-liquid" aria-hidden="true" />
        <canvas
          ref={canvasRef}
          className="bb-canvas"
          role="img"
          aria-label={t("relax.bricks.canvasLabel")}
          onPointerMove={pointerTo}
          onPointerDown={(e) => {
            pointerTo(e);
            if (phase === "serve" || phase === "cleared" || hud.held) doLaunch();
          }}
        />
      </div>
      <ul className="bb-effects" aria-label={t("relax.bricks.activeEffects")}>
        {active.map(({ kind, n, bad }) => (
          <li key={kind} className="bb-effect" data-bad={bad || undefined}>
            <span aria-hidden="true">{POWER_GLYPH[kind]}</span> {t(`relax.bricks.power.${kind}`)}
            {n ? <span className="mono"> {kind === "bomb" ? `×${n}` : `${n}s`}</span> : null}
          </li>
        ))}
      </ul>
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
        <label className="tmn-check bb-opt">
          <input
            type="checkbox"
            checked={saved.easy}
            onChange={(e) => {
              savePrefs({ ...savedRef.current, easy: e.target.checked });
              worldRef.current!.easy = e.target.checked;
            }}
          />
          <span>{t("relax.bricks.slowerBall")}</span>
        </label>
        <label className="tmn-check bb-opt">
          <input
            type="checkbox"
            checked={saved.effects}
            onChange={(e) => savePrefs({ ...savedRef.current, effects: e.target.checked })}
          />
          <span>{t("relax.bricks.visualEffects")}</span>
        </label>
      </div>
      <p className="muted bb-foot">
        {saved.bestLevel > 0 ? t("relax.bricks.bestLevel", { level: saved.bestLevel }) : " "}
      </p>
    </div>
  );
}
