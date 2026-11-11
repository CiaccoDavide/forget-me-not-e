/** Memory pairs (#134): find the matching symbols. */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { dailySeed } from "../../daily";
import type { GameProps } from "../../registry";
import { localDayKey } from "../../stats";
import { SIZES, deal, flip, isDone, settle, type PairsState, type SizeId } from "./engine";
import "./pairs.css";

type Saved = { size: SizeId; bests: Partial<Record<SizeId, number>> };

const SIZE_IDS = Object.keys(SIZES) as SizeId[];
const SYMBOLS = ["●", "▲", "■", "◆", "★", "♥", "♣", "♠", "☀", "☂", "☾", "✿", "♪", "⚑", "✈", "☕", "⚓", "✂"];
const HIDE_MS = 900;
const seed = () => (Math.random() * 0xffffffff) >>> 0;

function readSaved(raw: unknown): Saved {
  const out: Saved = { size: "m", bests: {} };
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<Saved>;
  if (s.size && SIZE_IDS.includes(s.size)) out.size = s.size;
  if (s.bests && typeof s.bests === "object") {
    for (const id of SIZE_IDS) {
      const v = Number(s.bests[id]);
      if (Number.isFinite(v) && v > 0) out.bests[id] = v;
    }
  }
  return out;
}

const pairsOf = (id: SizeId) => (SIZES[id].cols * SIZES[id].rows) / 2;

export default function PairsGame({ paused, stats, saveProgress, reportResult, setStatus, celebrate }: GameProps) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState<Saved>(() => readSaved(stats.progress));
  const [state, setState] = useState<PairsState>(() => deal(pairsOf(readSaved(stats.progress).size), seed()));
  const [seconds, setSeconds] = useState(0);
  const [focus, setFocus] = useState(0);
  const [announce, setAnnounce] = useState("");
  /** Day key while the board on screen is the daily deal. */
  const [daily, setDaily] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const stateRef = useRef(state);
  stateRef.current = state;
  const done = isDone(state);
  const started = state.moves > 0 || state.open.length > 0;

  useEffect(() => {
    if (!started || done || paused) return;
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [started, done, paused]);

  // A mismatched pair turns back by itself after a moment.
  useEffect(() => {
    if (state.open.length < 2 || paused) return;
    const id = window.setTimeout(() => setState((s) => settle(s)), HIDE_MS);
    return () => window.clearTimeout(id);
  }, [state.open, paused]);

  useEffect(() => {
    setStatus(t("relax.pairs.status", { moves: state.moves, seconds }));
  }, [state.moves, seconds, setStatus, t]);

  const startNew = useCallback((next: Saved, day: string | null = null) => {
    savedRef.current = next;
    setSaved(next);
    setDaily(day);
    // The daily deal is the same all day for a given board size.
    setState(deal(pairsOf(next.size), day ? dailySeed(day, `pairs:${next.size}`) : seed()));
    setSeconds(0);
    setFocus(0);
    setAnnounce("");
  }, []);

  const onFlip = (idx: number) => {
    if (paused) return;
    const prev = stateRef.current;
    const next = flip(prev, idx);
    if (next === prev) return;
    stateRef.current = next;
    setState(next);
    if (next.moves > prev.moves) {
      setAnnounce(next.open.length === 0 ? t("relax.pairs.match") : t("relax.pairs.noMatch"));
    }
    if (isDone(next)) {
      const cur = savedRef.current;
      const best = cur.bests[cur.size];
      const bests = best == null || next.moves < best ? { ...cur.bests, [cur.size]: next.moves } : cur.bests;
      const nextSaved = { ...cur, bests };
      savedRef.current = nextSaved;
      setSaved(nextSaved);
      reportResult({ won: true, score: next.moves, lowerIsBetter: true });
      celebrate();
      saveProgress(nextSaved);
    }
  };

  const { cols, rows } = SIZES[saved.size];
  const onKeyDown = (e: React.KeyboardEvent) => {
    const r = Math.floor(focus / cols);
    const c = focus % cols;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
    let next: number | null = null;
    if (e.key === "ArrowUp") next = Math.max(0, r - 1) * cols + c;
    else if (e.key === "ArrowDown") next = Math.min(rows - 1, r + 1) * cols + c;
    else if (e.key === "ArrowLeft") next = r * cols + Math.min(cols - 1, Math.max(0, c - rtl));
    else if (e.key === "ArrowRight") next = r * cols + Math.min(cols - 1, Math.max(0, c + rtl));
    if (next == null) return;
    e.preventDefault();
    setFocus(next);
    requestAnimationFrame(() => gridRef.current?.querySelector<HTMLElement>(`[data-idx="${next}"]`)?.focus());
  };

  const best = saved.bests[saved.size];
  return (
    <div className="mp">
      <div className="mp-top">
        <div className="mode-segmented mp-seg" role="group" aria-label={t("relax.pairs.size")}>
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
              {SIZES[id].cols}×{SIZES[id].rows}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn"
          aria-pressed={daily != null}
          onClick={() => startNew(savedRef.current, localDayKey())}
        >
          {t("relax.pairs.daily")}
        </button>
        <button type="button" className="btn" onClick={() => startNew(savedRef.current)}>
          {t("relax.pairs.newGame")}
        </button>
      </div>
      <p className="mp-message" role="status" aria-live="polite">
        {done ? t("relax.pairs.done", { moves: state.moves }) : announce || " "}
      </p>
      <div
        ref={gridRef}
        className="mp-grid"
        role="grid"
        aria-label={t("relax.pairs.board")}
        style={{ gridTemplateColumns: `repeat(${cols}, var(--mp-card))` }}
        onKeyDown={onKeyDown}
      >
        {state.cards.map((card, idx) => {
          const shown = card.up || card.matched;
          const where = t("relax.pairs.cardAt", { row: Math.floor(idx / cols) + 1, col: (idx % cols) + 1 });
          const what = card.matched
            ? t("relax.pairs.cardMatched", { n: card.face + 1 })
            : card.up
              ? t("relax.pairs.cardUp", { n: card.face + 1 })
              : t("relax.pairs.cardDown");
          return (
            <button
              key={idx}
              type="button"
              role="gridcell"
              className="mp-card"
              data-idx={idx}
              data-up={card.up || undefined}
              data-matched={card.matched || undefined}
              tabIndex={idx === focus ? 0 : -1}
              aria-label={`${where}: ${what}`}
              onFocus={() => setFocus(idx)}
              onClick={() => onFlip(idx)}
            >
              {shown ? SYMBOLS[card.face] : ""}
            </button>
          );
        })}
      </div>
      <p className="muted mp-foot">
        {best != null ? t("relax.pairs.best", { moves: best }) : " "}
      </p>
    </div>
  );
}
