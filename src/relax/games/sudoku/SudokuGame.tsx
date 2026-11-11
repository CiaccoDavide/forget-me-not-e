/** Sudoku (#134): pencil marks, conflict highlighting, undo/redo, hints, auto-save. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { GameProps } from "../../registry";
import { localDayKey } from "../../stats";
import {
  conflicts,
  dailySeed,
  generate,
  hint,
  isSolved,
  type Difficulty,
} from "./engine";
import "./sudoku.css";

type Snapshot = { values: number[]; notes: number[] };
type Saved = {
  difficulty: Difficulty;
  seed: number;
  /** Day key when this is the daily puzzle. */
  day: string | null;
  values: number[];
  notes: number[];
  showConflicts: boolean;
  done: boolean;
  /** Time spent on this puzzle so far (#154). */
  seconds: number;
};

const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];
const randomSeed = () => (Math.random() * 0xffffffff) >>> 0;
const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function fresh(difficulty: Difficulty, day: string | null, showConflicts = true): Saved {
  const seed = day ? dailySeed(day, difficulty) : randomSeed();
  return {
    difficulty,
    seed,
    day,
    values: generate(seed, difficulty).puzzle,
    notes: Array(81).fill(0),
    showConflicts,
    done: false,
    seconds: 0,
  };
}

function readSaved(raw: unknown, today: string): Saved {
  const s = (raw && typeof raw === "object" ? raw : null) as Partial<Saved> | null;
  const ok =
    s &&
    DIFFICULTIES.includes(s.difficulty as Difficulty) &&
    Number.isFinite(s.seed) &&
    Array.isArray(s.values) &&
    s.values.length === 81 &&
    Array.isArray(s.notes) &&
    s.notes.length === 81;
  if (!ok) return fresh("easy", today);
  // Yesterday's daily puzzle is replaced by today's.
  if (s.day && s.day !== today) return fresh(s.difficulty as Difficulty, today, s.showConflicts !== false);
  return {
    difficulty: s.difficulty as Difficulty,
    seed: Number(s.seed) >>> 0,
    day: typeof s.day === "string" ? s.day : null,
    values: s.values!.map((v) => (Number.isInteger(v) && v >= 0 && v <= 9 ? v : 0)),
    notes: s.notes!.map((v) => (Number.isInteger(v) ? v & 0x3fe : 0)),
    showConflicts: s.showConflicts !== false,
    done: s.done === true,
    seconds: Number.isFinite(s.seconds) && Number(s.seconds) > 0 ? Math.floor(Number(s.seconds)) : 0,
  };
}

export default function SudokuGame({ paused, fresh: restarted, stats, saveProgress, reportResult, setStatus, celebrate }: GameProps) {
  const { t } = useTranslation();
  const today = useMemo(() => localDayKey(), []);
  const [game, setGame] = useState<Saved>(() => {
    const s = readSaved(stats.progress, today);
    // Frame Restart: same puzzle, cleared entries.
    return restarted && !s.done ? { ...fresh(s.difficulty, s.day, s.showConflicts), seed: s.seed, values: generate(s.seed, s.difficulty).puzzle } : s;
  });
  const [sel, setSel] = useState(40);
  const [noteMode, setNoteMode] = useState(false);
  const undo = useRef<Snapshot[]>([]);
  const redo = useRef<Snapshot[]>([]);
  const gridRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef(game);
  gameRef.current = game;

  const { puzzle, solution } = useMemo(() => generate(game.seed, game.difficulty), [game.seed, game.difficulty]);
  const bad = useMemo(() => conflicts(game.values), [game.values]);
  const filled = game.values.filter(Boolean).length;

  // Clock: runs while the puzzle is open and unsolved. It is written to
  // disk together with the next entry, not every second.
  const [seconds, setSeconds] = useState(game.seconds);
  const secondsRef = useRef(seconds);
  secondsRef.current = seconds;
  useEffect(() => {
    if (paused || game.done) return;
    const id = window.setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [paused, game.done]);

  useEffect(() => {
    setStatus(`${filled}/81 · ${formatTime(seconds)}`);
  }, [filled, seconds, setStatus]);

  const commit = useCallback(
    (next: Saved) => {
      gameRef.current = next;
      setGame(next);
      saveProgress(next);
    },
    [saveProgress],
  );

  const change = useCallback(
    (values: number[], notes: number[]) => {
      const cur = gameRef.current;
      if (cur.done) return;
      undo.current.push({ values: cur.values, notes: cur.notes });
      redo.current = [];
      const done = isSolved(values);
      const spent = Math.max(1, secondsRef.current);
      if (done) {
        reportResult({ won: true, score: spent, lowerIsBetter: true });
        celebrate();
      }
      commit({ ...cur, values, notes, done, seconds: spent });
    },
    [celebrate, commit, reportResult],
  );

  const setDigit = useCallback(
    (idx: number, digit: number, asNote: boolean) => {
      const cur = gameRef.current;
      if (paused || cur.done || puzzle[idx]) return;
      const values = cur.values.slice();
      const notes = cur.notes.slice();
      if (digit === 0) {
        if (!values[idx] && !notes[idx]) return;
        values[idx] = 0;
        notes[idx] = 0;
      } else if (asNote) {
        if (values[idx]) return;
        notes[idx] = notes[idx]! ^ (1 << digit);
      } else {
        values[idx] = values[idx] === digit ? 0 : digit;
        notes[idx] = 0;
      }
      change(values, notes);
    },
    [change, paused, puzzle],
  );

  const step = useCallback(
    (from: Snapshot[], to: Snapshot[]) => {
      const cur = gameRef.current;
      const snap = from.pop();
      if (!snap || cur.done) return;
      to.push({ values: cur.values, notes: cur.notes });
      commit({ ...cur, ...snap, seconds: secondsRef.current });
    },
    [commit],
  );

  const giveHint = useCallback(() => {
    const cur = gameRef.current;
    if (paused || cur.done) return;
    const h = hint(cur.values, solution);
    if (!h) return;
    setSel(h.idx);
    const values = cur.values.slice();
    const notes = cur.notes.slice();
    values[h.idx] = h.digit;
    notes[h.idx] = 0;
    change(values, notes);
  }, [change, paused, solution]);

  const start = (difficulty: Difficulty, day: string | null) => {
    undo.current = [];
    redo.current = [];
    commit(fresh(difficulty, day, gameRef.current.showConflicts));
    setSeconds(0);
    setSel(40);
  };

  const focusCell = (idx: number) => {
    setSel(idx);
    requestAnimationFrame(() => gridRef.current?.querySelector<HTMLElement>(`[data-idx="${idx}"]`)?.focus());
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const r = Math.floor(sel / 9);
    const c = sel % 9;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
    const k = e.key;
    let next: number | null = null;
    if (k === "ArrowUp") next = Math.max(0, r - 1) * 9 + c;
    else if (k === "ArrowDown") next = Math.min(8, r + 1) * 9 + c;
    else if (k === "ArrowLeft") next = r * 9 + Math.min(8, Math.max(0, c - rtl));
    else if (k === "ArrowRight") next = r * 9 + Math.min(8, Math.max(0, c + rtl));
    else if (/^[1-9]$/.test(k)) setDigit(sel, Number(k), noteMode !== e.shiftKey);
    else if (k === "Backspace" || k === "Delete" || k === "0") setDigit(sel, 0, false);
    else if (k === "n" || k === "N") setNoteMode((v) => !v);
    else if (k === "z" || k === "Z") step(undo.current, redo.current);
    else if (k === "y" || k === "Y") step(redo.current, undo.current);
    else if (k === "h" || k === "H") giveHint();
    else return;
    e.preventDefault();
    if (next != null) focusCell(next);
  };

  const selected = game.values[sel] ?? 0;

  return (
    <div className="sdk">
      <div className="sdk-top">
        <div className="mode-segmented sdk-seg" role="group" aria-label={t("relax.sudoku.difficulty")}>
          {DIFFICULTIES.map((d) => (
            <button
              key={d}
              type="button"
              className={game.difficulty === d ? "active" : ""}
              aria-pressed={game.difficulty === d}
              onClick={() => start(d, game.day ? today : null)}
            >
              {t(`relax.sudoku.levels.${d}`)}
            </button>
          ))}
        </div>
        <button type="button" className="btn" aria-pressed={game.day != null} onClick={() => start(game.difficulty, today)}>
          {t("relax.sudoku.daily")}
        </button>
        <button type="button" className="btn" onClick={() => start(game.difficulty, null)}>
          {t("relax.sudoku.newPuzzle")}
        </button>
      </div>

      <p className="sdk-message" role="status" aria-live="polite">
        {game.done ? t("relax.sudoku.solvedIn", { time: formatTime(game.seconds) }) : game.day ? t("relax.sudoku.dailyNote") : " "}
      </p>

      <div
        ref={gridRef}
        className="sdk-grid"
        role="grid"
        aria-label={t("relax.sudoku.board")}
        onKeyDown={onKeyDown}
      >
        {game.values.map((v, idx) => {
          const given = puzzle[idx] !== 0;
          const r = Math.floor(idx / 9);
          const c = idx % 9;
          const related = r === Math.floor(sel / 9) || c === sel % 9;
          const conflict = game.showConflicts && bad.has(idx);
          const where = t("relax.sudoku.cellAt", { row: r + 1, col: c + 1 });
          const what = v
            ? `${v}${given ? `, ${t("relax.sudoku.given")}` : ""}${conflict ? `, ${t("relax.sudoku.conflict")}` : ""}`
            : t("relax.sudoku.empty");
          return (
            <button
              key={idx}
              type="button"
              role="gridcell"
              className="sdk-cell"
              data-idx={idx}
              data-given={given || undefined}
              data-sel={idx === sel || undefined}
              data-related={related || undefined}
              data-same={(v !== 0 && v === selected && idx !== sel) || undefined}
              data-conflict={conflict || undefined}
              data-br={c === 2 || c === 5 || undefined}
              data-bb={r === 2 || r === 5 || undefined}
              tabIndex={idx === sel ? 0 : -1}
              aria-label={`${where}: ${what}`}
              aria-selected={idx === sel}
              onClick={() => setSel(idx)}
              onFocus={() => setSel(idx)}
            >
              {v ? (
                v
              ) : game.notes[idx] ? (
                <span className="sdk-notes" aria-hidden>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                    <span key={d}>{game.notes[idx]! & (1 << d) ? d : ""}</span>
                  ))}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="sdk-pad" role="group" aria-label={t("relax.sudoku.pad")}>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
          <button key={d} type="button" className="btn sdk-key" disabled={game.done} onClick={() => setDigit(sel, d, noteMode)}>
            {d}
          </button>
        ))}
      </div>
      <div className="sdk-tools">
        <button type="button" className="btn" disabled={game.done} onClick={() => setDigit(sel, 0, false)}>
          {t("relax.sudoku.erase")}
        </button>
        <button type="button" className={`btn${noteMode ? " btn-primary" : ""}`} aria-pressed={noteMode} onClick={() => setNoteMode((v) => !v)}>
          {t("relax.sudoku.notes")}
        </button>
        <button type="button" className="btn" disabled={game.done} onClick={() => step(undo.current, redo.current)}>
          {t("relax.sudoku.undo")}
        </button>
        <button type="button" className="btn" disabled={game.done} onClick={() => step(redo.current, undo.current)}>
          {t("relax.sudoku.redo")}
        </button>
        <button type="button" className="btn" disabled={game.done} onClick={giveHint}>
          {t("relax.sudoku.hint")}
        </button>
        <label className="sync-check sdk-opt">
          <input
            type="checkbox"
            checked={game.showConflicts}
            onChange={(e) => commit({ ...gameRef.current, showConflicts: e.target.checked })}
          />
          <span>{t("relax.sudoku.showConflicts")}</span>
        </label>
      </div>
    </div>
  );
}
