/**
 * Inkfall (#178): a calm peg-board. The rules live in `engine.ts` and the
 * boards come from `generate.ts`; this component runs the loop, reads the
 * pointer and the keyboard, draws, and shows the menu and the results.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { dailySeed } from "../../daily";
import { createFluid, type Fluid } from "../../fluid";
import type { GameProps } from "../../registry";
import { localDayKey } from "../../stats";
import {
  BUMPER_R,
  LAUNCH_X,
  LAUNCH_Y,
  PEG_R,
  POWER_IDS,
  WORLD_H,
  WORLD_W,
  clampAim,
  createStepper,
  createWorld,
  drainEvents,
  previewPath,
  shoot,
  type Board,
  type Ev,
  type PegKind,
  type PowerId,
  type World,
} from "./engine";
import { ballCount, generate, runBoard } from "./generate";
import { draw, drawPeg, feedEffects, noEffects, readPalette, stepEffects, type Effects, type Palette } from "./render";
import "./pegs.css";

/** Every daily board has the same, middling difficulty. */
const DAILY_DIFFICULTY = 4;

type RunSave = {
  mode: "endless" | "daily";
  seed: number;
  /** 1-based board of an endless run. */
  board: number;
  /** Score when the board began, then updated after every shot. */
  score: number;
  ballsLeft: number;
  /** Ids of the pegs already cleared from this board. */
  cleared: number[];
  wideShots: number;
  guide: boolean;
  day: string | null;
};
type Saved = { effects: boolean; dailyDay: string | null; dailyBest: number; run: RunSave | null };
type Screen = "menu" | "play" | "won" | "over";
type Hud = { score: number; balls: number; goals: number };

const whole = (v: unknown): number => (Number.isFinite(v) && Number(v) > 0 ? Math.floor(Number(v)) : 0);

function readSaved(raw: unknown): Saved {
  const s = (raw && typeof raw === "object" ? raw : {}) as { [K in keyof Saved]?: unknown };
  const r = (s.run && typeof s.run === "object" ? s.run : null) as { [K in keyof RunSave]?: unknown } | null;
  const day = typeof r?.day === "string" ? r.day : null;
  const mode = r?.mode === "daily" ? "daily" : "endless";
  // A daily board from another day is not worth resuming.
  const ok = r != null && Number.isFinite(r.seed) && whole(r.board) >= 1 && whole(r.ballsLeft) >= 1 && (mode === "endless" || day === localDayKey());
  return {
    effects: s.effects !== false,
    dailyDay: typeof s.dailyDay === "string" ? s.dailyDay : null,
    dailyBest: whole(s.dailyBest),
    run: ok
      ? {
          mode,
          seed: Number(r.seed) >>> 0,
          board: whole(r.board),
          score: whole(r.score),
          ballsLeft: whole(r.ballsLeft),
          cleared: Array.isArray(r.cleared) ? r.cleared.filter((n): n is number => Number.isInteger(n) && n >= 0) : [],
          wideShots: whole(r.wideShots),
          guide: r.guide === true,
          day,
        }
      : null,
  };
}

const boardOf = (run: RunSave): Board => (run.mode === "daily" ? generate(run.seed, DAILY_DIFFICULTY) : runBoard(run.seed, run.board));

type LegendKind = { kind: PegKind; power: PowerId | null };

/** A peg of one kind, drawn the way the board draws it. */
function PegIcon({ kind, power }: LegendKind) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.height = 24 * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, 24, 24);
    drawPeg(ctx, readPalette(canvas), kind, power, 12, 12, kind === "bumper" ? BUMPER_R * 0.75 : PEG_R, false);
  }, [kind, power]);
  return <canvas ref={ref} className="pg-icon" aria-hidden />;
}

const usePrefersReducedMotion = (): boolean => {
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
};

const f01 = (v: number) => Math.max(0.02, Math.min(0.98, v));

export default function PegsGame({ paused, stats, saveProgress, reportResult, setStatus, celebrate }: GameProps) {
  const { t } = useTranslation();
  const initial = useMemo(() => readSaved(stats.progress), [stats.progress]);
  const savedRef = useRef<Saved>(initial);
  const worldRef = useRef<World | null>(null);
  const boardRef = useRef<Board | null>(null);
  const [screen, setScreen] = useState<Screen>("menu");
  const [, setVersion] = useState(0);
  const [hud, setHud] = useState<Hud>({ score: 0, balls: 0, goals: 0 });
  const [note, setNote] = useState("");
  const [fast, setFast] = useState(false);
  const [legend, setLegend] = useState<LegendKind[]>([]);
  const reducedMotion = usePrefersReducedMotion();
  const effectsOn = savedRef.current.effects && !reducedMotion;
  const effectsRef = useRef(effectsOn);
  effectsRef.current = effectsOn;
  const [fluidOn, setFluidOn] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bgRef = useRef<HTMLCanvasElement>(null);
  const fluidRef = useRef<Fluid | null>(null);
  const paletteRef = useRef<Palette | null>(null);
  const fxRef = useRef<Effects>(noEffects());
  const aimRef = useRef(0);
  const keysRef = useRef({ left: false, right: false, fast: false });
  const armedRef = useRef(false);
  const modeRef = useRef<RunSave["mode"]>("endless");
  const fastRef = useRef(false);
  fastRef.current = fast;
  const refresh = () => setVersion((n) => n + 1);

  const persist = useCallback(() => saveProgress(savedRef.current), [saveProgress]);

  const paint = useCallback((now: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const w = worldRef.current;
    if (!canvas || !ctx || !w) return;
    const dpr = window.devicePixelRatio || 1;
    const want = Math.round((canvas.clientWidth || WORLD_W) * dpr);
    if (canvas.width !== want) {
      canvas.width = want;
      canvas.height = Math.round((want * WORLD_H) / WORLD_W);
    }
    paletteRef.current ??= readPalette(canvas);
    const pal = paletteRef.current;
    const fluid = fluidRef.current;
    const liquid = fluid != null && !fluid.isLost();
    draw(ctx, w, pal, canvas.width / WORLD_W, {
      fx: fxRef.current,
      now,
      still: !effectsRef.current,
      clear: liquid,
      aim: aimRef.current,
      preview: w.phase === "aim" ? previewPath(w, aimRef.current, w.guide) : [],
    });
    if (liquid) fluid.render(pal.rgb.bg, pal.rgb.text, 0.4);
  }, []);

  /** Open the board a run is on. */
  const openBoard = useCallback(
    (run: RunSave) => {
      savedRef.current = { ...savedRef.current, run };
      modeRef.current = run.mode;
      const board = boardOf(run);
      boardRef.current = board;
      const w = createWorld(board, run);
      worldRef.current = w;
      fxRef.current = noEffects();
      aimRef.current = 0;
      const kinds: LegendKind[] = [{ kind: "goal", power: null }];
      for (const id of POWER_IDS) if (board.pegs.some((p) => p.power === id)) kinds.push({ kind: "power", power: id });
      if (board.pegs.some((p) => p.kind === "bumper")) kinds.push({ kind: "bumper", power: null });
      setLegend(kinds);
      setHud({ score: w.score, balls: w.ballsLeft, goals: w.goalsLeft });
      setNote("");
      setFast(false);
      setScreen("play");
      requestAnimationFrame(() => {
        paint(performance.now());
        canvasRef.current?.focus();
      });
    },
    [paint],
  );

  const startRun = useCallback(
    (mode: "endless" | "daily") => {
      const day = localDayKey();
      const seed = mode === "daily" ? dailySeed(day, "pegs:daily") : (Math.random() * 0xffffffff) >>> 0;
      const board = mode === "daily" ? generate(seed, DAILY_DIFFICULTY) : runBoard(seed, 1);
      const run: RunSave = { mode, seed, board: 1, score: 0, ballsLeft: board.balls, cleared: [], wideShots: 0, guide: false, day: mode === "daily" ? day : null };
      openBoard(run);
      persist();
    },
    [openBoard, persist],
  );

  /** Keep the saved run in step with the board after a shot. */
  const saveShot = useCallback(() => {
    const w = worldRef.current;
    const board = boardRef.current;
    const run = savedRef.current.run;
    if (!w || !board || !run) return;
    const left = new Set(w.pegs.map((p) => p.id));
    savedRef.current = {
      ...savedRef.current,
      run: { ...run, score: w.score, ballsLeft: w.ballsLeft, cleared: board.pegs.filter((p) => !left.has(p.id)).map((p) => p.id), wideShots: w.wideShots, guide: w.guide },
    };
    persist();
  }, [persist]);

  const finish = useCallback(
    (w: World) => {
      const run = savedRef.current.run!;
      const won = w.phase === "won";
      if (won) celebrate();
      if (run.mode === "daily") {
        // A daily board can be tried again; only a clear is recorded.
        const day = localDayKey();
        const best = savedRef.current.dailyDay === day ? savedRef.current.dailyBest : 0;
        savedRef.current = { ...savedRef.current, run: null, dailyDay: won ? day : savedRef.current.dailyDay, dailyBest: won ? Math.max(best, w.score) : savedRef.current.dailyBest };
        if (won) reportResult({ won: true, score: w.score });
      } else if (won) {
        savedRef.current = { ...savedRef.current, run: { ...run, board: run.board + 1, score: w.score, ballsLeft: ballCount(run.board + 1), cleared: [], wideShots: 0, guide: false } };
      } else {
        // The run ends here: boards cleared make it a win, the total is the score.
        savedRef.current = { ...savedRef.current, run: null };
        reportResult({ won: run.board > 1, score: w.score });
      }
      // Reporting clears the saved blob, so it is written again after.
      persist();
      setHud({ score: w.score, balls: w.ballsLeft, goals: w.goalsLeft });
      setScreen(won ? "won" : "over");
    },
    [celebrate, persist, reportResult],
  );

  const drop = useCallback(() => {
    const w = worldRef.current;
    if (w && shoot(w, aimRef.current)) setHud((h) => ({ ...h, balls: w.ballsLeft }));
  }, []);

  const onBoard = screen !== "menu";
  // Liquid background: only with effects on and WebGL2 available.
  useEffect(() => {
    const canvas = bgRef.current;
    if (!effectsOn || !canvas || !onBoard) return;
    const fluid = createFluid(canvas);
    if (!fluid) return;
    fluidRef.current = fluid;
    setFluidOn(true);
    return () => {
      fluidRef.current = null;
      fluid.dispose();
      setFluidOn(false);
    };
  }, [effectsOn, onBoard]);

  // The loop: stops entirely while paused or away from a board.
  useEffect(() => {
    if (paused || screen !== "play") return;
    const advance = createStepper();
    let last = performance.now();
    let raf = 0;
    let hudAt = 0;
    let noteUntil = 0;
    let slow = 0;
    let frames = 0;
    const frame = () => {
      const now = performance.now();
      const w = worldRef.current;
      if (!w) return;
      const elapsed = Math.max(0, (now - last) / 1000);
      const dt = Math.min(0.05, elapsed);
      last = now;
      const keys = keysRef.current;
      if (w.phase === "aim") aimRef.current = clampAim(aimRef.current + ((keys.right ? 1 : 0) - (keys.left ? 1 : 0)) * 1.2 * dt);
      const motion = effectsRef.current;
      const speed = w.phase !== "fly" ? 1 : keys.fast || fastRef.current ? 3 : w.slowmo > 0 && motion ? 0.3 : 1;
      advance(w, elapsed, speed);
      const events: Ev[] = drainEvents(w);
      const fx = fxRef.current;
      feedEffects(fx, events, now, (e) => t("relax.pegs.bonusLine", { name: t(`relax.pegs.bonus.${e.id}`), pts: e.pts }));
      stepEffects(fx, dt);
      for (const e of events) {
        if (e.type === "bonus") {
          setNote(t("relax.pegs.bonusLine", { name: t(`relax.pegs.bonus.${e.id}`), pts: e.pts }));
          noteUntil = now + 2600;
        } else if (e.type === "power") {
          setNote(t(`relax.pegs.power.${e.id}`));
          noteUntil = now + 2600;
        } else if (e.type === "shotEnd") saveShot();
      }
      if (noteUntil > 0 && now > noteUntil) {
        noteUntil = 0;
        setNote("");
      }
      const fluid = fluidRef.current;
      const pal = paletteRef.current;
      if (fluid && pal && motion) {
        if (fluid.isLost()) {
          fluidRef.current = null;
          setFluidOn(false);
        } else {
          const cells = 96 / WORLD_W;
          for (const b of w.balls) fluid.splat(f01(b.x / WORLD_W), f01(b.y / WORLD_H), b.vx * cells * 0.25, b.vy * cells * 0.25, pal.rgb.text, 0.03, 0.02);
          for (const e of events) {
            if (e.type === "light") fluid.burst(f01(e.x / WORLD_W), f01(e.y / WORLD_H), 18, pal.rgb[e.kind === "goal" ? "warn" : e.kind === "power" ? "ok" : "accent"], 0.28, 0.035);
            else if (e.type === "lastGoal") fluid.burst(f01(e.x / WORLD_W), f01(e.y / WORLD_H), 200, pal.rgb.warn, 1.1, 0.3);
          }
          fluid.step(dt);
          // Too slow for this machine: halve the grid, then give the liquid up.
          frames += 1;
          if (elapsed > 0.024) slow += 1;
          if (frames >= 120) {
            if (slow > 48 && !fluid.degrade()) {
              fluidRef.current = null;
              fluid.dispose();
              setFluidOn(false);
            }
            frames = 0;
            slow = 0;
          }
        }
      }
      paint(now);
      if (now - hudAt > 100) {
        hudAt = now;
        setHud((h) => (h.score === w.score && h.balls === w.ballsLeft && h.goals === w.goalsLeft ? h : { score: w.score, balls: w.ballsLeft, goals: w.goalsLeft }));
      }
      if (w.phase === "won" || w.phase === "over") {
        finish(w);
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [finish, paint, paused, saveShot, screen, t]);

  // Redraw on resize and when the theme changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const again = () => {
      paletteRef.current = null;
      paint(performance.now());
    };
    again();
    const ro = new ResizeObserver(again);
    ro.observe(canvas);
    const mo = new MutationObserver(again);
    mo.observe(document.documentElement, { attributes: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [paint, screen, fluidOn]);

  useEffect(() => {
    if (paused || screen !== "play") {
      keysRef.current = { left: false, right: false, fast: false };
      return;
    }
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA");
    const set = (e: KeyboardEvent, down: boolean) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
      const key = e.key.toLowerCase();
      const keys = keysRef.current;
      if (key === "arrowleft" || key === "a") keys.left = down;
      else if (key === "arrowright" || key === "d") keys.right = down;
      else if (key === "f") keys.fast = down;
      else if (key === " " || key === "enter") {
        // On a focused button these would also press it.
        if (e.target instanceof HTMLButtonElement) return;
        if (down && !e.repeat) drop();
      } else return;
      e.preventDefault();
    };
    const down = (e: KeyboardEvent) => set(e, true);
    const up = (e: KeyboardEvent) => set(e, false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [drop, paused, screen]);

  const saved = savedRef.current;
  const run = saved.run;

  useEffect(() => {
    if (screen === "menu" || !run) {
      setStatus("");
      return;
    }
    const line = run.mode === "daily" ? t("relax.pegs.statusDaily", { score: hud.score }) : t("relax.pegs.statusLine", { board: run.board - (screen === "won" ? 1 : 0), score: hud.score });
    setStatus(note ? `${line} · ${note}` : line);
  });

  const effectsToggle = (
    <label className="pg-check">
      <input
        type="checkbox"
        checked={saved.effects}
        disabled={reducedMotion}
        onChange={(e) => {
          savedRef.current = { ...savedRef.current, effects: e.target.checked };
          persist();
          refresh();
        }}
      />
      <span>{t("relax.pegs.visualEffects")}</span>
    </label>
  );

  if (screen === "menu") {
    const today = localDayKey();
    return (
      <div className="pg">
        <div className="pg-card pg-menu">
          <h3>{t("relax.pegs.menuTitle")}</h3>
          {run ? (
            <button type="button" className="btn btn-primary pg-choice" autoFocus onClick={() => openBoard(run)}>
              <span className="pg-choice-name">{run.mode === "daily" ? t("relax.pegs.continueDaily") : t("relax.pegs.continueRun", { n: run.board, score: run.score })}</span>
            </button>
          ) : null}
          <button type="button" className={`btn pg-choice${run ? "" : " btn-primary"}`} onClick={() => startRun("endless")}>
            <span className="pg-choice-name">{t("relax.pegs.endless")}</span>
            <span className="pg-choice-hint">{t("relax.pegs.endlessHint")}</span>
          </button>
          <button type="button" className="btn pg-choice" onClick={() => startRun("daily")}>
            <span className="pg-choice-name">{t("relax.pegs.daily")}</span>
            <span className="pg-choice-hint">
              {t("relax.pegs.dailyHint")}
              {saved.dailyDay === today ? ` ${t("relax.pegs.dailyBest", { score: saved.dailyBest })}` : ""}
            </span>
          </button>
          {effectsToggle}
        </div>
      </div>
    );
  }

  const aimAt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * WORLD_W;
    const y = ((e.clientY - rect.top) / rect.height) * WORLD_H;
    aimRef.current = clampAim(Math.atan2(x - LAUNCH_X, Math.max(8, y - LAUNCH_Y)));
  };
  const toMenu = () => {
    worldRef.current = null;
    setScreen("menu");
  };

  return (
    <div className="pg">
      <div className="pg-board" data-fluid={fluidOn || undefined}>
        <canvas ref={bgRef} className="pg-liquid" aria-hidden="true" />
        <canvas
          ref={canvasRef}
          className="pg-canvas"
          tabIndex={0}
          role="img"
          aria-label={t("relax.pegs.canvasLabel")}
          onPointerDown={(e) => {
            if (paused || screen !== "play") return;
            e.currentTarget.setPointerCapture(e.pointerId);
            aimAt(e);
            armedRef.current = true;
          }}
          onPointerMove={(e) => {
            // A mouse aims by hovering; a finger aims while it is down.
            if (screen === "play" && (e.pointerType === "mouse" || armedRef.current)) aimAt(e);
          }}
          onPointerUp={() => {
            if (!armedRef.current) return;
            armedRef.current = false;
            if (!paused && screen === "play") drop();
          }}
          onPointerCancel={() => {
            armedRef.current = false;
          }}
        />
        {screen === "won" && run ? (
          <div className="pg-overlay">
            <div className="pg-card" role="dialog" aria-label={run.mode === "endless" ? t("relax.pegs.wonTitle", { n: run.board - 1 }) : t("relax.pegs.wonDaily")}>
              <h3>{run.mode === "endless" ? t("relax.pegs.wonTitle", { n: run.board - 1 }) : t("relax.pegs.wonDaily")}</h3>
              <p className="pg-total">{t("relax.pegs.total", { score: hud.score })}</p>
              <div className="pg-row">
                <button type="button" className="btn btn-primary" autoFocus onClick={() => openBoard(run)}>
                  {t("relax.pegs.nextBoard")}
                </button>
                <button type="button" className="btn btn-ghost" onClick={toMenu}>
                  {t("relax.pegs.toMenu")}
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {screen === "won" && !run ? (
          <div className="pg-overlay">
            <div className="pg-card" role="dialog" aria-label={t("relax.pegs.wonDaily")}>
              <h3>{t("relax.pegs.wonDaily")}</h3>
              <p className="pg-total">{t("relax.pegs.total", { score: hud.score })}</p>
              <p className="pg-note">{t("relax.pegs.dailyBest", { score: saved.dailyBest })}</p>
              <div className="pg-row">
                <button type="button" className="btn btn-primary" autoFocus onClick={toMenu}>
                  {t("relax.pegs.toMenu")}
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {screen === "over" ? (
          <div className="pg-overlay">
            <div className="pg-card" role="dialog" aria-label={t("relax.pegs.overTitle")}>
              <h3>{t("relax.pegs.overTitle")}</h3>
              <p className="pg-total">{t("relax.pegs.total", { score: hud.score })}</p>
              <p className="pg-note">{t("relax.pegs.overText", { n: hud.goals })}</p>
              <div className="pg-row">
                <button type="button" className="btn btn-primary" autoFocus onClick={() => startRun(modeRef.current)}>
                  {modeRef.current === "daily" ? t("relax.pegs.tryAgain") : t("relax.pegs.newRun")}
                </button>
                <button type="button" className="btn btn-ghost" onClick={toMenu}>
                  {t("relax.pegs.toMenu")}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="pg-side">
        <dl className="pg-tiles">
          <div className="pg-tile">
            <dt>{t("relax.pegs.score")}</dt>
            <dd>{hud.score}</dd>
          </div>
          <div className="pg-tile">
            <dt>{t("relax.pegs.balls")}</dt>
            <dd>{hud.balls}</dd>
          </div>
          <div className="pg-tile">
            <dt>{t("relax.pegs.goals")}</dt>
            <dd>{hud.goals}</dd>
          </div>
        </dl>
        <p className="pg-bonus" role="status">
          {note}
        </p>
        <button type="button" className="btn" aria-pressed={fast} disabled={screen !== "play"} onClick={() => setFast((f) => !f)}>
          {t("relax.pegs.fast")}
        </button>
        <p className="pg-label">{t("relax.pegs.legendTitle")}</p>
        <ul className="pg-legend">
          {legend.map((l) => (
            <li key={l.power ?? l.kind}>
              <PegIcon kind={l.kind} power={l.power} />
              <span>{l.power ? t(`relax.pegs.power.${l.power}`) : l.kind === "goal" ? t("relax.pegs.goalPeg") : t("relax.pegs.bumper")}</span>
            </li>
          ))}
        </ul>
        {effectsToggle}
        <p className="pg-note">{t("relax.pegs.keysHint")}</p>
      </div>
    </div>
  );
}
