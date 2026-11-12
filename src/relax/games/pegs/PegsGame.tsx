/**
 * Pebblefall (#178): calm peg-board. Aim, drop, watch the cascade.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { dailySeed } from "../../daily";
import { sprayParticles, stepParticles, type Particle } from "../../particles";
import type { GameProps } from "../../registry";
import { createFluid, type Fluid } from "../bricks/fluid";
import {
  WORLD_H,
  WORLD_W,
  aimFromPointer,
  createWorld,
  drainEvents,
  goalsLeft,
  launch,
  nextBoard,
  setAim,
  tick,
  worldFromProgress,
  type GameEvent,
  type World,
} from "./engine";
import { draw, readPalette, type Palette } from "./render";
import "./pegs.css";

type Mode = "endless" | "daily";
type Saved = {
  mode: Mode;
  effects: boolean;
  seed?: number;
  difficulty?: number;
  boardIndex?: number;
  score?: number;
  ballsLeft?: number;
};

type PtKind = "hit" | "clear" | "power";

function localDayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function readSaved(raw: unknown): Saved {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<Saved>;
  return {
    mode: s.mode === "daily" ? "daily" : "endless",
    effects: s.effects !== false,
    seed: typeof s.seed === "number" ? s.seed : undefined,
    difficulty: typeof s.difficulty === "number" ? s.difficulty : undefined,
    boardIndex: typeof s.boardIndex === "number" ? s.boardIndex : undefined,
    score: typeof s.score === "number" ? s.score : undefined,
    ballsLeft: typeof s.ballsLeft === "number" ? s.ballsLeft : undefined,
  };
}

const usePrefersReducedMotion = (): boolean => {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true,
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

function newSeed(mode: Mode): number {
  if (mode === "daily") return dailySeed(localDayKey(), "pegs:daily");
  return (Math.random() * 0xffffffff) >>> 0;
}

export default function PegsGame({
  paused,
  fresh,
  stats,
  saveProgress,
  reportResult,
  setStatus,
  celebrate,
}: GameProps) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState<Saved>(() => readSaved(stats.progress));
  const reducedMotion = usePrefersReducedMotion();
  const effectsOn = saved.effects && !reducedMotion;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bgRef = useRef<HTMLCanvasElement>(null);
  const worldRef = useRef<World | null>(null);
  const fluidRef = useRef<Fluid | null>(null);
  const particlesRef = useRef<Particle<PtKind>[]>([]);
  const reportedRef = useRef(false);
  const ffRef = useRef(false);
  const keysRef = useRef({ left: false, right: false });
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const effectsRef = useRef(effectsOn);
  effectsRef.current = effectsOn;
  const celebrateRef = useRef(celebrate);
  celebrateRef.current = celebrate;
  const reportRef = useRef(reportResult);
  reportRef.current = reportResult;
  const setStatusRef = useRef(setStatus);
  setStatusRef.current = setStatus;
  const saveRef = useRef(saveProgress);
  saveRef.current = saveProgress;

  const persist = useCallback((w: World, mode: Mode, effects: boolean) => {
    saveRef.current({
      mode,
      effects,
      seed: w.board.seed,
      difficulty: w.board.difficulty,
      boardIndex: w.boardIndex,
      score: w.score,
      ballsLeft: w.ballsLeft,
    });
  }, []);

  const boot = useCallback(
    (mode: Mode, resume: boolean) => {
      const prev = readSaved(stats.progress);
      let w: World;
      if (
        resume &&
        !fresh &&
        prev.seed != null &&
        prev.difficulty != null &&
        prev.boardIndex != null &&
        prev.score != null &&
        prev.ballsLeft != null &&
        prev.mode === mode
      ) {
        w = worldFromProgress({
          seed: prev.seed,
          difficulty: prev.difficulty,
          boardIndex: prev.boardIndex,
          score: prev.score,
          ballsLeft: prev.ballsLeft,
        });
      } else {
        const seed = newSeed(mode);
        w = createWorld(seed, mode === "daily" ? 4 : 1, 1);
      }
      worldRef.current = w;
      reportedRef.current = false;
      particlesRef.current = [];
      setSaved((s) => ({ ...s, mode }));
      persist(w, mode, savedRef.current.effects);
    },
    [fresh, persist, stats.progress],
  );

  useEffect(() => {
    boot(saved.mode, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- boot once on mount / fresh
  }, [fresh]);

  useEffect(() => {
    const canvas = bgRef.current;
    if (!effectsOn || !canvas) {
      fluidRef.current?.dispose();
      fluidRef.current = null;
      return;
    }
    const fluid = createFluid(canvas);
    fluidRef.current = fluid;
    return () => {
      fluid?.dispose();
      if (fluidRef.current === fluid) fluidRef.current = null;
    };
  }, [effectsOn]);

  const toWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: WORLD_W / 2, y: 80 };
    const r = canvas.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * WORLD_W,
      y: ((clientY - r.top) / r.height) * WORLD_H,
    };
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keysRef.current.left = e.type === "keydown";
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keysRef.current.right = e.type === "keydown";
      if (e.type !== "keydown" || e.repeat) return;
      const w = worldRef.current;
      if (!w || paused) return;
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (w.phase === "aim") launch(w);
        else if (w.phase === "cleared") {
          const seed =
            savedRef.current.mode === "daily"
              ? dailySeed(localDayKey(), `pegs:daily:${w.boardIndex + 1}`)
              : (Math.random() * 0xffffffff) >>> 0;
          const next = nextBoard(w, seed);
          worldRef.current = next;
          reportedRef.current = false;
          persist(next, savedRef.current.mode, savedRef.current.effects);
        } else if (w.phase === "over" && !reportedRef.current) {
          reportedRef.current = true;
          reportRef.current({ score: w.score, won: false });
          saveRef.current({ mode: savedRef.current.mode, effects: savedRef.current.effects });
        }
      }
      if (e.key === "f" || e.key === "F") ffRef.current = true;
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === "f" || e.key === "F") ffRef.current = false;
      onKey(e);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
    };
  }, [paused, persist]);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const canvas = canvasRef.current;
      const w = worldRef.current;
      if (!canvas || !w) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const pal: Palette = readPalette(canvas);

      if (!paused) {
        if (w.phase === "aim") {
          const { left, right } = keysRef.current;
          if (left) setAim(w, w.aim - 1.6 * dt);
          if (right) setAim(w, w.aim + 1.6 * dt);
        }
        const steps = ffRef.current && w.phase === "play" ? 4 : 1;
        acc += dt;
        const fixed = 1 / 120;
        while (acc >= fixed) {
          tick(w, steps);
          acc -= fixed;
        }
        const events = drainEvents(w);
        applyFx(w, events, pal);
        if (w.phase === "cleared" && !reportedRef.current) {
          // Board win — celebrate, keep run score for next board.
          celebrateRef.current();
          reportedRef.current = true;
          persist(w, savedRef.current.mode, savedRef.current.effects);
        }
        const bonus = w.statusBonus ? ` · ${w.statusBonus}` : "";
        setStatusRef.current(
          t("relax.pegs.status", {
            board: w.boardIndex,
            score: w.score,
            balls: w.ballsLeft,
            goals: goalsLeft(w),
          }) + bonus,
        );
        if (w.phase === "aim" || w.phase === "play") {
          persist(w, savedRef.current.mode, savedRef.current.effects);
        }
      }

      particlesRef.current = stepParticles(particlesRef.current, dt, 280);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        draw(ctx, w, pal, {
          effects: effectsRef.current,
          time: w.time,
          pulse: reducedMotion ? 1 : 0.85 + Math.sin(now / 180) * 0.15,
        });
        for (const p of particlesRef.current) {
          ctx.globalAlpha = Math.max(0, p.life / p.max);
          ctx.fillStyle = p.kind === "clear" ? pal.warn : p.kind === "power" ? pal.ok : pal.accent;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      const fluid = fluidRef.current;
      if (fluid && effectsRef.current) {
        fluid.step(dt);
        fluid.render(pal.rgb.text, pal.rgb.accent, 0.22);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [paused, persist, reducedMotion, t]);

  function applyFx(w: World, events: readonly GameEvent[], pal: Palette): void {
    if (!effectsRef.current) return;
    const fluid = fluidRef.current;
    for (const e of events) {
      switch (e.type) {
        case "pegHit":
          sprayParticles(particlesRef.current, {
            x: e.x,
            y: e.y,
            count: 4 + Math.min(8, e.chain),
            speed: 80,
            kind: "hit",
          });
          fluid?.burst(e.x / WORLD_W, e.y / WORLD_H, 20 + e.chain * 2, pal.rgb.accent, 0.35, 0.04);
          break;
        case "pegClear":
          sprayParticles(particlesRef.current, {
            x: e.x,
            y: e.y,
            count: 10,
            speed: 120,
            kind: "clear",
            lift: 0.4,
          });
          fluid?.burst(e.x / WORLD_W, e.y / WORLD_H, 48, e.goal ? pal.rgb.warn : pal.rgb.ok, 0.7, 0.06);
          break;
        case "power":
          sprayParticles(particlesRef.current, {
            x: e.x,
            y: e.y,
            count: 14,
            speed: 140,
            kind: "power",
          });
          fluid?.burst(e.x / WORLD_W, e.y / WORLD_H, 70, pal.rgb.ok, 0.9, 0.08);
          break;
        case "boardClear":
          fluid?.burst(0.5, 0.4, 200, pal.rgb.accent, 1.1, 0.28);
          break;
        default:
          break;
      }
    }
    for (const b of w.balls) {
      fluid?.splat(b.x / WORLD_W, b.y / WORLD_H, b.vx * 0.02, b.vy * 0.02, pal.rgb.text, 0.02, 0.02);
    }
  }

  const onPointer = (e: ReactPointerEvent) => {
    const w = worldRef.current;
    if (!w || paused || w.phase !== "aim") return;
    const { x, y } = toWorld(e.clientX, e.clientY);
    aimFromPointer(w, x, y);
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    const w = worldRef.current;
    if (!w || paused) return;
    if (w.phase === "aim") {
      onPointer(e);
      launch(w);
    } else if (w.phase === "cleared") {
      const seed =
        saved.mode === "daily"
          ? dailySeed(localDayKey(), `pegs:daily:${w.boardIndex + 1}`)
          : (Math.random() * 0xffffffff) >>> 0;
      const next = nextBoard(w, seed);
      worldRef.current = next;
      reportedRef.current = false;
      persist(next, saved.mode, saved.effects);
    } else if (w.phase === "over" && !reportedRef.current) {
      reportedRef.current = true;
      reportResult({ score: w.score, won: false });
      saveProgress({ mode: saved.mode, effects: saved.effects });
    }
  };

  return (
    <div className="pegs-root">
      <div
        className="pegs-stage"
        onPointerMove={onPointer}
        onPointerUp={onPointerUp}
        role="application"
        aria-label={t("relax.games.pegs.title")}
      >
        <canvas ref={bgRef} className="pegs-bg" width={WORLD_W} height={WORLD_H} aria-hidden />
        <canvas ref={canvasRef} className="pegs-fg" width={WORLD_W} height={WORLD_H} />
      </div>
      <div className="pegs-toolbar">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => boot("endless", false)}
        >
          {t("relax.pegs.endless")}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => boot("daily", false)}>
          {t("relax.pegs.daily")}
        </button>
        <label>
          <input
            type="checkbox"
            checked={saved.effects}
            onChange={(e) => {
              const next = { ...savedRef.current, effects: e.target.checked };
              setSaved(next);
              saveProgress(next);
            }}
          />
          {t("relax.pegs.effects")}
        </label>
        <span className="muted">{t("relax.pegs.fastForwardHint")}</span>
      </div>
    </div>
  );
}
