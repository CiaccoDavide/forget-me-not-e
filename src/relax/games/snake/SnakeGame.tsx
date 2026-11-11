/** Snake (#134): grid snake on a canvas, coloured from theme tokens. */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { GameProps } from "../../registry";
import { createSnake, enqueue, tick, type Dir, type SnakeState } from "./engine";
import "./snake.css";

type Speed = "slow" | "normal" | "fast";
type Saved = { wrap: boolean; speed: Speed };

const GRID = 20;
const CELL = 20;
const TICK_MS: Record<Speed, number> = { slow: 170, normal: 115, fast: 78 };
const SPEEDS: Speed[] = ["slow", "normal", "fast"];
const KEY_DIR: Record<string, Dir> = {
  arrowup: "up", w: "up", arrowdown: "down", s: "down",
  arrowleft: "left", a: "left", arrowright: "right", d: "right",
};
const seed = () => (Math.random() * 0xffffffff) >>> 0;

function readSaved(raw: unknown): Saved {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<Saved>;
  return { wrap: s.wrap === true, speed: SPEEDS.includes(s.speed as Speed) ? (s.speed as Speed) : "normal" };
}

export default function SnakeGame({ paused, stats, saveProgress, reportResult, setStatus }: GameProps) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState<Saved>(() => readSaved(stats.progress));
  const [started, setStarted] = useState(false);
  const [alive, setAlive] = useState(true);
  const [score, setScore] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<SnakeState | null>(null);
  if (!stateRef.current) stateRef.current = createSnake(GRID, GRID, readSaved(stats.progress).wrap, seed());
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const s = stateRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !s || !ctx) return;
    const cs = getComputedStyle(canvas);
    const v = (name: string, fb: string) => cs.getPropertyValue(name).trim() || fb;
    const dpr = window.devicePixelRatio || 1;
    const size = GRID * CELL;
    if (canvas.width !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    // Food: a ring, so it differs from the body by shape.
    if (s.food >= 0) {
      const fx = (s.food % s.w) * CELL + CELL / 2;
      const fy = Math.floor(s.food / s.w) * CELL + CELL / 2;
      ctx.strokeStyle = v("--warn", "#d4b06a");
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(fx, fy, CELL / 2 - 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    s.body.forEach((idx, i) => {
      const x = (idx % s.w) * CELL;
      const y = Math.floor(idx / s.w) * CELL;
      ctx.fillStyle = i === 0 ? v("--text", "#eee") : v("--accent", "#8eb4d8");
      ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
      if (i === 0) {
        ctx.fillStyle = v("--bg", "#000");
        ctx.fillRect(x + CELL / 2 - 3, y + CELL / 2 - 3, 6, 6);
      }
    });
  }, []);

  useEffect(() => {
    draw();
    const mo = new MutationObserver(draw);
    mo.observe(document.documentElement, { attributes: true });
    return () => mo.disconnect();
  }, [draw]);

  useEffect(() => {
    setStatus(t("relax.snake.status", { score }));
  }, [score, setStatus, t]);

  // Game clock: stops while paused, before the first move and after the end.
  useEffect(() => {
    if (paused || !started || !alive) return;
    const id = window.setInterval(() => {
      const next = tick(stateRef.current!);
      stateRef.current = next;
      setScore(next.score);
      draw();
      if (!next.alive) {
        setAlive(false);
        reportResult({ won: next.score > 0, score: next.score });
        // reportResult clears progress; keep the settings.
        saveProgress(savedRef.current);
      }
    }, TICK_MS[saved.speed]);
    return () => window.clearInterval(id);
  }, [alive, draw, paused, reportResult, saveProgress, saved.speed, started]);

  const turn = useCallback(
    (dir: Dir) => {
      if (paused || !stateRef.current!.alive) return;
      stateRef.current = enqueue(stateRef.current!, dir);
      setStarted(true);
    },
    [paused],
  );

  const restart = useCallback((next: Saved) => {
    savedRef.current = next;
    setSaved(next);
    stateRef.current = createSnake(GRID, GRID, next.wrap, seed());
    setStarted(false);
    setAlive(true);
    setScore(0);
    requestAnimationFrame(draw);
  }, [draw]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const dir = KEY_DIR[e.key.toLowerCase()];
      if (!dir) return;
      e.preventDefault();
      turn(dir);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [turn]);

  const update = (patch: Partial<Saved>) => {
    const next = { ...savedRef.current, ...patch };
    saveProgress(next);
    restart(next);
  };

  return (
    <div className="sn">
      <div className="sn-top">
        <div className="mode-segmented sn-seg" role="group" aria-label={t("relax.snake.speed")}>
          {SPEEDS.map((sp) => (
            <button
              key={sp}
              type="button"
              className={saved.speed === sp ? "active" : ""}
              aria-pressed={saved.speed === sp}
              onClick={() => update({ speed: sp })}
            >
              {t(`relax.snake.speeds.${sp}`)}
            </button>
          ))}
        </div>
        <label className="sync-check sn-opt">
          <input type="checkbox" checked={saved.wrap} onChange={(e) => update({ wrap: e.target.checked })} />
          <span>{t("relax.snake.wrap")}</span>
        </label>
      </div>
      <canvas
        ref={canvasRef}
        className="sn-canvas"
        role="img"
        aria-label={t("relax.snake.canvasLabel")}
        onPointerDown={(e) => {
          swipe.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          const from = swipe.current;
          swipe.current = null;
          if (!from) return;
          const dx = e.clientX - from.x;
          const dy = e.clientY - from.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
          turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
        }}
      />
      <p className="sn-message" role="status" aria-live="polite">
        {!alive ? t("relax.snake.over", { score }) : !started ? t("relax.snake.ready") : " "}
      </p>
      <div className="sn-pad" role="group" aria-label={t("relax.snake.pad")}>
        {(["up", "left", "down", "right"] as Dir[]).map((dir) => (
          <button
            key={dir}
            type="button"
            className="btn sn-key"
            data-dir={dir}
            disabled={!alive}
            aria-label={t(`relax.snake.dirs.${dir}`)}
            onClick={() => turn(dir)}
          >
            {{ up: "▲", left: "◀", down: "▼", right: "▶" }[dir]}
          </button>
        ))}
      </div>
      {!alive ? (
        <button type="button" className="btn btn-primary" onClick={() => restart(savedRef.current)}>
          {t("relax.snake.playAgain")}
        </button>
      ) : null}
    </div>
  );
}
