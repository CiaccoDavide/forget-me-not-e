import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { appendReviewLog, readReviewLog, readSrs, writeSrs } from "./api";
import type { CardDef } from "./parse";
import {
  dueForecast,
  effectiveReviews,
  newCardsToday,
  pickDueCards,
  retention,
  streakDays,
  type ReviewLogEntry,
} from "./reviewStats";
import {
  SRS_VERSION,
  cardIdentity,
  gradeCard,
  migrateSrsIds,
  type SrsCardState,
  type SrsGrade,
  type SrsStateFile,
} from "./srs";
import "./reviewPanel.css";

type Props = {
  cards: CardDef[];
  /** Open note, for "this note only". */
  activePath?: string | null;
  onOpenNote?: (path: string) => void;
  onClose: () => void;
};

const GRADES: Array<[SrsGrade, string]> = [
  ["again", "cards.gradeAgain"],
  ["hard", "cards.gradeHard"],
  ["good", "cards.gradeGood"],
  ["easy", "cards.gradeEasy"],
];
const FORECAST_DAYS = 30;

export function ReviewPanel({ cards, activePath = null, onOpenNote, onClose }: Props) {
  const { t } = useTranslation();
  const [srs, setSrs] = useState<SrsStateFile | null>(null);
  const [log, setLog] = useState<ReviewLogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [noteOnly, setNoteOnly] = useState(false);
  /** Last grade of this session, for Undo. */
  const [last, setLast] = useState<{ cardId: string; prev: SrsCardState | undefined } | null>(null);
  /** Force recompute after grade without waiting for file round-trip. */
  const [tick, setTick] = useState(0);
  const cardsRef = useRef(cards);
  cardsRef.current = cards;

  useEffect(() => {
    let cancelled = false;
    void Promise.all([readSrs(), readReviewLog()])
      .then(async ([file, entries]) => {
        if (cancelled) return;
        // Bring progress over from position-based ids / edited fronts (#111).
        const migrated = migrateSrsIds(file, cardsRef.current);
        if (migrated.changed) await writeSrs(migrated.file);
        if (cancelled) return;
        setSrs(migrated.file);
        setLog(entries);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const reviews = useMemo(() => effectiveReviews(log), [log]);
  const scopePath = noteOnly && activePath ? activePath : null;

  const dueCards = useMemo(() => {
    void tick;
    if (!srs) return [];
    const now = Date.now();
    return pickDueCards(cards, srs, now, { scopePath, newDoneToday: newCardsToday(reviews, now) });
  }, [cards, reviews, scopePath, srs, tick]);

  const stats = useMemo(() => {
    void tick;
    if (!srs) return null;
    const now = Date.now();
    const scoped = scopePath ? cards.filter((c) => c.notePath === scopePath) : cards;
    return {
      forecast: dueForecast(scoped, srs, now, FORECAST_DAYS),
      retention: retention(reviews, now),
      streak: streakDays(reviews, now),
    };
  }, [cards, reviews, scopePath, srs, tick]);

  const current = dueCards[0] ?? null;

  useEffect(() => {
    setRevealed(false);
  }, [current?.id]);

  const save = useCallback(async (next: SrsStateFile, entry: ReviewLogEntry | null) => {
    await writeSrs(next);
    if (entry) await appendReviewLog(entry);
    setSrs(next);
    if (entry) setLog((l) => [...l, entry]);
    setTick((n) => n + 1);
    setRevealed(false);
  }, []);

  const applyGrade = useCallback(
    async (grade: SrsGrade) => {
      if (!current || !srs || busy) return;
      setBusy(true);
      setError(null);
      try {
        const prev = srs.cards[current.id];
        const graded = { ...gradeCard(prev, grade), ...cardIdentity(current) };
        await save(
          { ...srs, version: SRS_VERSION, cards: { ...srs.cards, [current.id]: graded } },
          {
            ts: Date.now(),
            cardId: current.id,
            grade,
            intervalDays: graded.intervalDays,
            ...(prev ? {} : { isNew: true }),
          },
        );
        setLast({ cardId: current.id, prev });
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [busy, current, save, srs],
  );

  const undo = useCallback(async () => {
    if (!last || !srs || busy) return;
    setBusy(true);
    setError(null);
    try {
      const nextCards = { ...srs.cards };
      if (last.prev) nextCards[last.cardId] = last.prev;
      else delete nextCards[last.cardId];
      await save({ ...srs, cards: nextCards }, { ts: Date.now(), cardId: last.cardId, undo: true });
      setLast(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [busy, last, save, srs]);

  const setCap = useCallback(
    (value: number) => {
      if (!srs) return;
      const next: SrsStateFile = { ...srs };
      if (value > 0) next.newPerDay = value;
      else delete next.newPerDay;
      setSrs(next);
      setTick((n) => n + 1);
      void writeSrs(next).catch((e) => setError(e instanceof Error ? e.message : String(e)));
    },
    [srs],
  );

  // Space reveals, 1–4 grade, Z undoes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "BUTTON" || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === " " && current && !revealed) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed && /^[1-4]$/.test(e.key)) {
        e.preventDefault();
        void applyGrade(GRADES[Number(e.key) - 1]![0]);
      } else if (e.key === "z" || e.key === "Z") {
        e.preventDefault();
        void undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [applyGrade, current, revealed, undo]);

  const peak = stats ? Math.max(1, ...stats.forecast) : 1;
  const scopedTotal = scopePath ? cards.filter((c) => c.notePath === scopePath).length : cards.length;

  return (
    <div className="editor-pane tmn-pane review-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">{t("cards.reviewTitle")}</div>
        </div>
        <div className="editor-toolbar-right">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
      </div>

      <div className="review-body">
        <p className="muted">
          {t("cards.dueCount", { due: dueCards.length, total: scopedTotal })}
        </p>

        {srs && cards.length > 0 && (
          <div className="review-options">
            {activePath ? (
              <label className="tmn-check">
                <input type="checkbox" checked={noteOnly} onChange={(e) => setNoteOnly(e.target.checked)} />
                <span>{t("cards.scopeNote")}</span>
              </label>
            ) : null}
            <label className="review-cap">
              <span>{t("cards.newPerDay")}</span>
              <input
                type="number"
                className="field"
                min={0}
                max={999}
                value={srs.newPerDay ?? 0}
                onChange={(e) => setCap(Math.max(0, Math.min(999, Math.floor(Number(e.target.value) || 0))))}
              />
            </label>
            <button type="button" className="btn" disabled={!last || busy} onClick={() => void undo()}>
              {t("cards.undo")}
            </button>
          </div>
        )}

        {!srs && !error && <p className="muted">{t("common.loading")}</p>}

        {srs && cards.length === 0 && <p className="muted">{t("cards.noneInVault")}</p>}

        {(srs && cards.length > 0) || (stats && cards.length > 0) ? (
          <div className="review-main">
            <div className="review-stage">
              {srs && cards.length > 0 && !current && (
                <div className="review-caught-up">
                  <p>{t("cards.caughtUp")}</p>
                </div>
              )}

              {current && (
                <div className="review-card">
                  <div className="review-card-meta muted mono">
                    {current.notePath}
                    {current.variant.startsWith("c") ? ` · ${t("cards.clozeTag")}` : ""}
                    {current.variant === "r" ? ` · ${t("cards.reverseTag")}` : ""}
                    {onOpenNote && (
                      <>
                        {" · "}
                        <button
                          type="button"
                          className="btn btn-ghost review-open-note"
                          onClick={() => onOpenNote(current.notePath)}
                        >
                          {t("cards.openNote")}
                        </button>
                      </>
                    )}
                  </div>
                  <div className="review-card-face">
                    <div className="tmn-section-title">{revealed ? t("cards.back") : t("cards.front")}</div>
                    <div className="review-card-text">
                      {revealed ? current.back || t("cards.emptyBack") : current.front}
                    </div>
                  </div>
                  {!revealed ? (
                    <button type="button" className="btn btn-primary" disabled={busy} onClick={() => setRevealed(true)}>
                      {t("cards.reveal")}
                    </button>
                  ) : (
                    <div className="review-grades">
                      {GRADES.map(([g, key], i) => (
                        <button
                          key={g}
                          type="button"
                          className={`btn${g === "good" ? " btn-primary" : ""}`}
                          disabled={busy}
                          onClick={() => void applyGrade(g)}
                        >
                          <span className="muted mono review-grade-key">{i + 1}</span> {t(key)}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="muted review-keys">{t("cards.keysHint")}</p>
                </div>
              )}
            </div>

            {stats && cards.length > 0 && (
              <section className="tmn-card review-stats" aria-label={t("cards.statsTitle")}>
                <div className="tmn-section-title">{t("cards.statsTitle")}</div>
                <p className="review-stats-line">
                  {stats.retention.pct == null
                    ? t("cards.noReviewsYet")
                    : t("cards.retention", { pct: stats.retention.pct, total: stats.retention.total })}
                  {" · "}
                  {t("cards.streak", { count: stats.streak })}
                </p>
                <div className="muted review-forecast-title">{t("cards.forecastTitle", { days: FORECAST_DAYS })}</div>
                <div
                  className="review-forecast"
                  role="img"
                  aria-label={t("cards.forecastSummary", {
                    today: stats.forecast[0],
                    week: stats.forecast.slice(0, 7).reduce((a, b) => a + b, 0),
                    month: stats.forecast.reduce((a, b) => a + b, 0),
                  })}
                >
                  {stats.forecast.map((n, i) => (
                    <span
                      key={i}
                      className="review-forecast-bar"
                      data-empty={n === 0 || undefined}
                      title={`+${i}: ${n}`}
                      style={{ height: `${n === 0 ? 2 : Math.max(8, (n / peak) * 100)}%` }}
                    />
                  ))}
                </div>
                <p className="muted review-forecast-text">
                  {t("cards.forecastSummary", {
                    today: stats.forecast[0],
                    week: stats.forecast.slice(0, 7).reduce((a, b) => a + b, 0),
                    month: stats.forecast.reduce((a, b) => a + b, 0),
                  })}
                </p>
              </section>
            )}
          </div>
        ) : null}

        {error && <div className="tmn-error">{error}</div>}
      </div>
    </div>
  );
}
