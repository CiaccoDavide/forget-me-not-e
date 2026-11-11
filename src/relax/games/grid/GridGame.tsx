/** Clear the meadow (#132): mine-clearing grid puzzle, DOM grid for accessibility. */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { dailySeed } from "../../daily";
import type { GameProps } from "../../registry";
import { localDayKey } from "../../stats";
import {
  SIZES,
  chord,
  createBoard,
  flagsLeft,
  reveal,
  toggleFlag,
  type Board,
  type Cell,
  type SizeId,
} from "./engine";
import "./grid.css";

type Saved = { size: SizeId; noGuess: boolean; bests: Partial<Record<SizeId, number>> };

const SIZE_IDS = Object.keys(SIZES) as SizeId[];
const LONG_PRESS_MS = 450;

function readSaved(raw: unknown): Saved {
  const out: Saved = { size: "small", noGuess: true, bests: {} };
  if (!raw || typeof raw !== "object") return out;
  const s = raw as Partial<Saved>;
  if (s.size && SIZE_IDS.includes(s.size)) out.size = s.size;
  if (typeof s.noGuess === "boolean") out.noGuess = s.noGuess;
  if (s.bests && typeof s.bests === "object") {
    for (const id of SIZE_IDS) {
      const v = Number(s.bests[id]);
      if (Number.isFinite(v) && v > 0) out.bests[id] = v;
    }
  }
  return out;
}

const newSeed = () => (Math.random() * 0xffffffff) >>> 0;

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

type CellProps = {
  cell: Cell;
  idx: number;
  hit: boolean;
  focused: boolean;
  label: string;
  ended: boolean;
};

const CellView = memo(function CellView({ cell, idx, hit, focused, label, ended }: CellProps) {
  let content = "";
  let kind = "hidden";
  if (cell.open && cell.mine) {
    content = "✹";
    kind = hit ? "hit" : "mine";
  } else if (cell.open) {
    content = cell.adj > 0 ? String(cell.adj) : "";
    kind = "open";
  } else if (cell.flag) {
    content = "⚑";
    // After a loss, a flag on a safe cell was a mistake.
    kind = ended && !cell.mine ? "wrongflag" : "flag";
  }
  return (
    <button
      type="button"
      role="gridcell"
      className="mg-cell"
      data-idx={idx}
      data-kind={kind}
      data-n={cell.open && !cell.mine && cell.adj > 0 ? cell.adj : undefined}
      tabIndex={focused ? 0 : -1}
      aria-label={label}
    >
      {content}
    </button>
  );
});

export default function GridGame({ paused, stats, saveProgress, reportResult, setStatus, celebrate }: GameProps) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState<Saved>(() => readSaved(stats.progress));
  const [board, setBoard] = useState<Board>(() => {
    const s = readSaved(stats.progress);
    return createBoard(SIZES[s.size], newSeed(), s.noGuess);
  });
  const [seconds, setSeconds] = useState(0);
  const [focus, setFocus] = useState(0);
  /** Day key while the board on screen is the daily board. */
  const [daily, setDaily] = useState<string | null>(null);
  /** The daily board starts with a cell open; its clock waits for the first move. */
  const [touched, setTouched] = useState(true);
  const gridRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef(board);
  boardRef.current = board;
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const secondsRef = useRef(0);
  secondsRef.current = seconds;
  const press = useRef<{ timer: number; idx: number; fired: boolean } | null>(null);

  const startNew = useCallback((next: Saved, day: string | null = null) => {
    savedRef.current = next;
    setSaved(next);
    setDaily(day);
    setTouched(day == null);
    if (day) {
      // Daily board: one seed per day and size, always solvable by logic,
      // with the centre cell opened for you so everyone gets the same board.
      const size = SIZES[next.size];
      const centre = Math.floor(size.h / 2) * size.w + Math.floor(size.w / 2);
      setBoard(reveal(createBoard(size, dailySeed(day, `grid:${next.size}`), true), centre));
      setFocus(centre);
    } else {
      setBoard(createBoard(SIZES[next.size], newSeed(), next.noGuess));
      setFocus(0);
    }
    setSeconds(0);
  }, []);

  // Timer: runs only while a game is in play and the frame is not paused.
  useEffect(() => {
    if (board.state !== "playing" || paused || !touched) return;
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [board.state, paused, touched]);

  useEffect(() => {
    setStatus(`⚑ ${flagsLeft(board)} · ${formatTime(seconds)}`);
  }, [board, seconds, setStatus]);

  const apply = useCallback(
    (next: Board) => {
      const prev = boardRef.current;
      if (next === prev) return;
      boardRef.current = next;
      setBoard(next);
      if (prev.state !== next.state && (next.state === "won" || next.state === "lost")) {
        const won = next.state === "won";
        const time = Math.max(1, secondsRef.current);
        const cur = savedRef.current;
        const best = cur.bests[cur.size];
        const bests =
          won && (best == null || time < best) ? { ...cur.bests, [cur.size]: time } : cur.bests;
        const nextSaved = { ...cur, bests };
        savedRef.current = nextSaved;
        setSaved(nextSaved);
        reportResult({ won, score: time, lowerIsBetter: true });
        if (won) celebrate();
        // reportResult clears progress; settings and per-size bests live there.
        saveProgress(nextSaved);
      }
    },
    [celebrate, reportResult, saveProgress],
  );

  const act = useCallback(
    (idx: number, action: "reveal" | "flag") => {
      if (paused) return;
      const b = boardRef.current;
      const cell = b.cells[idx];
      if (!cell) return;
      setTouched(true);
      if (action === "flag") apply(toggleFlag(b, idx));
      else if (cell.open) apply(chord(b, idx));
      else apply(reveal(b, idx));
    },
    [apply, paused],
  );

  const idxOf = (target: EventTarget | null): number | null => {
    if (!(target instanceof HTMLElement)) return null;
    const el = target.closest<HTMLElement>("[data-idx]");
    return el ? Number(el.dataset.idx) : null;
  };

  const moveFocus = (idx: number) => {
    setFocus(idx);
    requestAnimationFrame(() =>
      gridRef.current?.querySelector<HTMLElement>(`[data-idx="${idx}"]`)?.focus(),
    );
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const idx = idxOf(e.target);
    if (idx == null) return;
    const { w, h } = board;
    const x = idx % w;
    const y = (idx - x) / w;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const step = rtl ? -1 : 1;
    let next: number | null = null;
    if (e.key === "ArrowRight") next = y * w + Math.min(w - 1, Math.max(0, x + step));
    else if (e.key === "ArrowLeft") next = y * w + Math.min(w - 1, Math.max(0, x - step));
    else if (e.key === "ArrowUp") next = Math.max(0, y - 1) * w + x;
    else if (e.key === "ArrowDown") next = Math.min(h - 1, y + 1) * w + x;
    else if (e.key === "Home") next = y * w;
    else if (e.key === "End") next = y * w + w - 1;
    else if (e.key === "f" || e.key === "F") {
      e.preventDefault();
      act(idx, "flag");
      return;
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      act(idx, "reveal");
      return;
    }
    if (next != null) {
      e.preventDefault();
      moveFocus(next);
    }
  };

  const clearPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
  };

  const labelFor = useCallback(
    (cell: Cell, idx: number): string => {
      const row = Math.floor(idx / board.w) + 1;
      const col = (idx % board.w) + 1;
      const where = t("relax.grid.cellAt", { row, col });
      if (cell.open && cell.mine) return `${where}: ${t("relax.grid.cellHazard")}`;
      if (cell.open) {
        return `${where}: ${
          cell.adj > 0 ? t("relax.grid.cellCount", { count: cell.adj }) : t("relax.grid.cellClear")
        }`;
      }
      return `${where}: ${cell.flag ? t("relax.grid.cellFlagged") : t("relax.grid.cellHidden")}`;
    },
    [board.w, t],
  );

  const ended = board.state === "won" || board.state === "lost";
  const best = saved.bests[saved.size];
  const style = useMemo(
    () => ({ gridTemplateColumns: `repeat(${board.w}, var(--mg-cell))` }),
    [board.w],
  );

  return (
    <div className="mg">
      <div className="mg-top">
        <div className="mode-segmented mg-sizes" role="group" aria-label={t("relax.grid.size")}>
          {SIZE_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={saved.size === id ? "active" : ""}
              aria-pressed={saved.size === id}
              onClick={() => {
                const next = { ...savedRef.current, size: id };
                saveProgress(next);
                startNew(next, daily ? localDayKey() : null);
              }}
            >
              {t(`relax.grid.sizes.${id}`)}
            </button>
          ))}
        </div>
        <label className="sync-check mg-opt">
          <input
            type="checkbox"
            checked={saved.noGuess}
            onChange={(e) => {
              const next = { ...savedRef.current, noGuess: e.target.checked };
              saveProgress(next);
              startNew(next);
            }}
          />
          <span>{t("relax.grid.noGuess")}</span>
        </label>
        <button
          type="button"
          className="btn"
          aria-pressed={daily != null}
          onClick={() => startNew(savedRef.current, localDayKey())}
        >
          {t("relax.grid.daily")}
        </button>
        <button type="button" className="btn" onClick={() => startNew(savedRef.current)}>
          {t("relax.grid.newGame")}
        </button>
      </div>

      <p className="mg-message" role="status" aria-live="polite">
        {board.state === "won"
          ? t("relax.grid.won", { time: formatTime(seconds) })
          : board.state === "lost"
            ? t("relax.grid.lost")
            : board.state === "ready"
              ? t("relax.grid.ready")
              : " "}
      </p>

      <div className="mg-scroll">
        <div
          ref={gridRef}
          className="mg-grid"
          role="grid"
          aria-label={t("relax.grid.board", { cols: board.w, rows: board.h })}
          aria-rowcount={board.h}
          aria-colcount={board.w}
          style={style}
          data-ended={ended || undefined}
          onKeyDown={onKeyDown}
          onFocus={(e) => {
            const idx = idxOf(e.target);
            if (idx != null) setFocus(idx);
          }}
          onClick={(e) => {
            const idx = idxOf(e.target);
            if (idx == null) return;
            // A long press already flagged this cell.
            if (press.current?.fired && press.current.idx === idx) {
              press.current = null;
              return;
            }
            act(idx, "reveal");
          }}
          onContextMenu={(e) => {
            const idx = idxOf(e.target);
            if (idx == null) return;
            e.preventDefault();
            if (press.current?.fired) return;
            act(idx, "flag");
          }}
          onPointerDown={(e) => {
            const idx = idxOf(e.target);
            clearPress();
            if (idx == null || e.pointerType === "mouse") {
              press.current = null;
              return;
            }
            const state = { idx, fired: false, timer: 0 };
            state.timer = window.setTimeout(() => {
              state.fired = true;
              act(idx, "flag");
            }, LONG_PRESS_MS);
            press.current = state;
          }}
          onPointerUp={clearPress}
          onPointerLeave={clearPress}
          onPointerCancel={clearPress}
        >
          {board.cells.map((cell, idx) => (
            <CellView
              key={idx}
              cell={cell}
              idx={idx}
              hit={board.hit === idx}
              focused={focus === idx}
              ended={board.state === "lost"}
              label={labelFor(cell, idx)}
            />
          ))}
        </div>
      </div>

      <p className="muted mg-foot">
        {best != null ? t("relax.grid.best", { time: formatTime(best) }) : t("relax.grid.noBest")}
        {board.state !== "ready" ? ` · ${t("relax.grid.seed", { seed: board.seed })}` : ""}
      </p>
    </div>
  );
}
