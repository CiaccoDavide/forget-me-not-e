/** Letterbloom (#131): daily and practice word-guessing game. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { GameProps } from "../../registry";
import { localDayKey } from "../../stats";
import {
  MAX_GUESSES,
  WORD_LENGTH,
  dailyAnswer,
  evaluateGuess,
  hardModeProblem,
  isAllowed,
  isOver,
  isWin,
  letterStates,
  type Mark,
} from "./engine";
import "./words.css";

type Mode = "daily" | "practice";
type Board = { answer: string; guesses: string[]; hard: boolean; counted?: boolean };
type Saved = { mode?: Mode; day?: string; daily?: Board; practice?: Board };

const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const MARK_GLYPH: Record<Mark, string> = { correct: "✓", present: "↔", absent: "" };

function readSaved(raw: unknown): Saved {
  if (!raw || typeof raw !== "object") return {};
  const s = raw as Saved;
  const board = (b: unknown): Board | undefined => {
    if (!b || typeof b !== "object") return undefined;
    const x = b as Board;
    if (typeof x.answer !== "string" || !Array.isArray(x.guesses)) return undefined;
    return {
      answer: x.answer,
      guesses: x.guesses.filter((g) => typeof g === "string").slice(0, MAX_GUESSES),
      hard: x.hard === true,
      counted: x.counted === true,
    };
  };
  return {
    mode: s.mode === "practice" ? "practice" : "daily",
    day: typeof s.day === "string" ? s.day : undefined,
    daily: board(s.daily),
    practice: board(s.practice),
  };
}

export default function WordGame({
  paused,
  fresh,
  stats,
  saveProgress,
  reportResult,
  setStatus,
  celebrate,
}: GameProps) {
  const { t } = useTranslation();
  const today = useMemo(() => localDayKey(), []);
  const [lists, setLists] = useState<{ answers: string[]; allowed: string } | null>(null);
  const [saved, setSaved] = useState<Saved>(() => {
    const s = readSaved(stats.progress);
    // Restart gives a new practice word; the daily word cannot be replayed.
    return fresh ? { ...s, practice: undefined } : s;
  });
  const [mode, setMode] = useState<Mode>(() => readSaved(stats.progress).mode ?? "daily");
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState("");
  const savedRef = useRef(saved);
  savedRef.current = saved;

  useEffect(() => {
    let alive = true;
    void Promise.all([
      import("./data/answers.en.json"),
      import("./data/allowed.en.json"),
    ]).then(([a, b]) => {
      if (alive) setLists({ answers: a.default as string[], allowed: b.default as string });
    });
    return () => {
      alive = false;
    };
  }, []);

  const commit = useCallback(
    (next: Saved) => {
      savedRef.current = next;
      setSaved(next);
      saveProgress(next);
    },
    [saveProgress],
  );

  // Make sure the board for the current mode exists (and is today's, for Daily).
  const board: Board | null = useMemo(() => {
    if (!lists) return null;
    if (mode === "daily") {
      const answer = dailyAnswer(lists.answers, today);
      if (saved.day === today && saved.daily?.answer === answer) return saved.daily;
      // A frame Restart clears progress; today's result still counts only once.
      return {
        answer,
        guesses: [],
        hard: saved.daily?.hard ?? false,
        counted: stats.lastPlayedDay === today,
      };
    }
    return saved.practice ?? null;
  }, [lists, mode, saved, stats.lastPlayedDay, today]);

  const newPractice = useCallback(() => {
    if (!lists) return;
    const answer = lists.answers[Math.floor(Math.random() * lists.answers.length)]!;
    setDraft("");
    setMessage("");
    commit({
      ...savedRef.current,
      mode: "practice",
      practice: { answer, guesses: [], hard: savedRef.current.practice?.hard ?? false },
    });
  }, [commit, lists]);

  useEffect(() => {
    if (lists && mode === "practice" && !saved.practice) newPractice();
  }, [lists, mode, saved.practice, newPractice]);

  const over = board ? isOver(board.answer, board.guesses) : false;
  const won = board ? isWin(board.answer, board.guesses) : false;

  useEffect(() => {
    setStatus(board ? `${board.guesses.length}/${MAX_GUESSES}` : "");
  }, [board, setStatus]);

  const writeBoard = useCallback(
    (next: Board) => {
      const base = savedRef.current;
      commit(
        mode === "daily"
          ? { ...base, mode, day: today, daily: next }
          : { ...base, mode, practice: next },
      );
    },
    [commit, mode, today],
  );

  const submit = useCallback(() => {
    if (!board || !lists || over) return;
    if (draft.length < WORD_LENGTH) {
      setMessage(t("relax.words.tooShort"));
      return;
    }
    if (!isAllowed(lists.allowed, draft)) {
      setMessage(t("relax.words.notInList"));
      return;
    }
    if (board.hard) {
      const problem = hardModeProblem(board.answer, board.guesses, draft);
      if (problem) {
        setMessage(
          problem.kind === "position"
            ? t("relax.words.hardPosition", {
                letter: problem.letter.toUpperCase(),
                position: problem.index + 1,
              })
            : t("relax.words.hardMissing", { letter: problem.letter.toUpperCase() }),
        );
        return;
      }
    }
    const guesses = [...board.guesses, draft];
    const finished = isOver(board.answer, guesses);
    const win = isWin(board.answer, guesses);
    setDraft("");
    setMessage(
      finished
        ? win
          ? t("relax.words.won", { count: guesses.length })
          : t("relax.words.lost", { word: board.answer.toUpperCase() })
        : "",
    );
    // Only the daily puzzle counts towards stats and streak, once per day.
    const count = finished && mode === "daily" && !board.counted;
    if (count) {
      reportResult({ won: win, score: guesses.length, lowerIsBetter: true, day: today });
    }
    if (win) celebrate();
    writeBoard({ ...board, guesses, counted: board.counted || count });
  }, [board, celebrate, draft, lists, mode, over, reportResult, t, today, writeBoard]);

  const press = useCallback(
    (key: string) => {
      if (paused || !board || over) return;
      if (key === "enter") submit();
      else if (key === "back") {
        setDraft((d) => d.slice(0, -1));
        setMessage("");
      } else if (/^[a-z]$/.test(key)) {
        setDraft((d) => (d.length < WORD_LENGTH ? d + key : d));
        setMessage("");
      }
    },
    [board, over, paused, submit],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "BUTTON")
      ) {
        // Buttons handle their own Enter/Space; letters still type.
        if (e.key === "Enter" || e.key === " ") return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        press("enter");
      } else if (e.key === "Backspace") {
        e.preventDefault();
        press("back");
      } else if (/^[a-zA-Z]$/.test(e.key)) {
        press(e.key.toLowerCase());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  if (!lists || !board) return <p className="muted">{t("common.loading")}</p>;

  const markLabel = (m: Mark) => t(`relax.words.mark.${m}`);
  const keys = letterStates(board.answer, board.guesses);
  const rows = Array.from({ length: MAX_GUESSES }, (_, r) => {
    const guess = board.guesses[r];
    if (guess) return { text: guess, marks: evaluateGuess(board.answer, guess) };
    if (r === board.guesses.length && !over) return { text: draft, marks: null };
    return { text: "", marks: null };
  });

  return (
    <div className="lb">
      <div className="lb-top">
        <div className="mode-segmented" role="group" aria-label={t("relax.words.mode")}>
          {(["daily", "practice"] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={mode === m ? "active" : ""}
              aria-pressed={mode === m}
              onClick={() => {
                setMode(m);
                setDraft("");
                setMessage("");
                commit({ ...savedRef.current, mode: m });
              }}
            >
              {t(`relax.words.${m}`)}
            </button>
          ))}
        </div>
        <label className="sync-check lb-hard">
          <input
            type="checkbox"
            checked={board.hard}
            disabled={board.guesses.length > 0 && !over}
            onChange={(e) => writeBoard({ ...board, hard: e.target.checked })}
          />
          <span>{t("relax.words.hardMode")}</span>
        </label>
      </div>

      <div className="lb-grid" role="list" aria-label={t("relax.words.board")}>
        {rows.map((row, r) => (
          <div
            key={r}
            role="listitem"
            className="lb-row"
            aria-label={
              row.marks
                ? t("relax.words.rowLabel", {
                    n: r + 1,
                    detail: row.text
                      .split("")
                      .map((ch, i) => `${ch.toUpperCase()} ${markLabel(row.marks![i]!)}`)
                      .join(", "),
                  })
                : t("relax.words.rowEmpty", { n: r + 1 })
            }
          >
            {Array.from({ length: WORD_LENGTH }, (_, i) => {
              const mark = row.marks?.[i];
              return (
                <span key={i} className="lb-tile" data-mark={mark} data-filled={row.text[i] ? "" : undefined} aria-hidden>
                  {(row.text[i] ?? "").toUpperCase()}
                  {mark ? <span className="lb-glyph">{MARK_GLYPH[mark]}</span> : null}
                </span>
              );
            })}
          </div>
        ))}
      </div>

      <p className="lb-message" role="status" aria-live="polite">
        {message ||
          (over
            ? won
              ? t("relax.words.won", { count: board.guesses.length })
              : t("relax.words.lost", { word: board.answer.toUpperCase() })
            : " ")}
      </p>

      {over ? (
        <div className="lb-after">
          {mode === "daily" ? (
            <span className="muted">{t("relax.words.doneToday")}</span>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setMode("practice");
              newPractice();
            }}
          >
            {t("relax.words.newPractice")}
          </button>
        </div>
      ) : null}

      <div className="lb-keys" aria-label={t("relax.words.keyboard")}>
        {KEY_ROWS.map((row, r) => (
          <div key={row} className="lb-key-row">
            {r === 2 ? (
              <button type="button" className="lb-key lb-key-wide" disabled={over || paused} onClick={() => press("enter")}>
                {t("relax.words.enter")}
              </button>
            ) : null}
            {row.split("").map((ch) => {
              const mark = keys[ch];
              return (
                <button
                  key={ch}
                  type="button"
                  className="lb-key"
                  data-mark={mark}
                  disabled={over || paused}
                  aria-label={mark ? `${ch.toUpperCase()}, ${markLabel(mark)}` : ch.toUpperCase()}
                  onClick={() => press(ch)}
                >
                  {ch.toUpperCase()}
                  {mark ? <span className="lb-glyph" aria-hidden>{MARK_GLYPH[mark] || "✕"}</span> : null}
                </button>
              );
            })}
            {r === 2 ? (
              <button
                type="button"
                className="lb-key lb-key-wide"
                disabled={over || paused}
                aria-label={t("relax.words.backspace")}
                onClick={() => press("back")}
              >
                ⌫
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
