import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { readSrs, writeSrs } from "./api";
import type { CardDef } from "./parse";
import {
  gradeCard,
  isDue,
  type SrsGrade,
  type SrsStateFile,
} from "./srs";
import "./reviewPanel.css";

type Props = {
  cards: CardDef[];
  onOpenNote?: (path: string) => void;
  onClose: () => void;
};

export function ReviewPanel({ cards, onOpenNote, onClose }: Props) {
  const { t } = useTranslation();
  const [srs, setSrs] = useState<SrsStateFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Force recompute after grade without waiting for file round-trip. */
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void readSrs()
      .then((file) => {
        if (!cancelled) setSrs(file);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const dueCards = useMemo(() => {
    void tick;
    if (!srs) return [];
    const now = Date.now();
    return cards.filter((c) => isDue(srs.cards[c.id], now));
  }, [cards, srs, tick]);

  const current = dueCards[0] ?? null;

  useEffect(() => {
    setRevealed(false);
  }, [current?.id]);

  const applyGrade = useCallback(
    async (grade: SrsGrade) => {
      if (!current || !srs || busy) return;
      setBusy(true);
      setError(null);
      try {
        const next: SrsStateFile = {
          version: 1,
          cards: {
            ...srs.cards,
            [current.id]: gradeCard(srs.cards[current.id], grade),
          },
        };
        await writeSrs(next);
        setSrs(next);
        setTick((n) => n + 1);
        setRevealed(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [busy, current, srs],
  );

  return (
    <div className="editor-pane sync-pane review-pane">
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
          {t("cards.dueCount", {
            due: dueCards.length,
            total: cards.length,
          })}
        </p>

        {!srs && !error && <p className="muted">{t("common.loading")}</p>}

        {srs && cards.length === 0 && (
          <p className="muted">{t("cards.noneInVault")}</p>
        )}

        {srs && cards.length > 0 && !current && (
          <div className="review-caught-up">
            <p>{t("cards.caughtUp")}</p>
          </div>
        )}

        {current && (
          <div className="review-card">
            <div className="review-card-meta muted mono">
              {current.notePath}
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
              <div className="insight-chart-title">
                {revealed ? t("cards.back") : t("cards.front")}
              </div>
              <div className="review-card-text">
                {revealed
                  ? current.back || t("cards.emptyBack")
                  : current.front}
              </div>
            </div>
            {!revealed ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => setRevealed(true)}
              >
                {t("cards.reveal")}
              </button>
            ) : (
              <div className="review-grades">
                {(
                  [
                    ["again", "cards.gradeAgain"],
                    ["hard", "cards.gradeHard"],
                    ["good", "cards.gradeGood"],
                    ["easy", "cards.gradeEasy"],
                  ] as const
                ).map(([g, key]) => (
                  <button
                    key={g}
                    type="button"
                    className={`btn${g === "good" ? " btn-primary" : ""}`}
                    disabled={busy}
                    onClick={() => void applyGrade(g)}
                  >
                    {t(key)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {error && <div className="sync-error">{error}</div>}
      </div>
    </div>
  );
}
