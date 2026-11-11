/** Review Assist's flashcard drafts before anything is inserted (#112). */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { isUsableDraft, parseCardDrafts, type CardDraft } from "./cardDrafts";

type Props = {
  reply: string;
  existingFronts: readonly string[];
  /** Missing when no note is open to receive the cards. */
  onInsert?: (cards: CardDraft[]) => void;
};

export function CardDraftPicker({ reply, existingFronts, onInsert }: Props) {
  const { t } = useTranslation();
  const initial = useMemo(() => parseCardDrafts(reply, existingFronts), [reply, existingFronts]);
  const [drafts, setDrafts] = useState(() => initial.map((c) => ({ ...c, keep: true })));
  const [done, setDone] = useState(false);

  if (initial.length === 0) {
    return <p className="muted assist-cards-none">{t("assist.cardsNone")}</p>;
  }
  if (done) return <p className="muted assist-cards-none">{t("assist.cardsInserted", { count: drafts.filter((d) => d.keep).length })}</p>;

  const chosen = drafts.filter((d) => d.keep && isUsableDraft(d));
  const edit = (i: number, patch: Partial<CardDraft & { keep: boolean }>) =>
    setDrafts((prev) => prev.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  return (
    <div className="assist-cards">
      <ul className="assist-cards-list">
        {drafts.map((d, i) => (
          <li key={i} className="assist-card-draft" data-off={!d.keep || undefined}>
            <input
              type="checkbox"
              checked={d.keep}
              aria-label={t("assist.cardsKeep", { n: i + 1 })}
              onChange={(e) => edit(i, { keep: e.target.checked })}
            />
            <div className="assist-card-fields">
              <label>
                <span className="muted">{t("cards.front")}</span>
                <textarea
                  className="field"
                  rows={2}
                  value={d.front}
                  disabled={!d.keep}
                  onChange={(e) => edit(i, { front: e.target.value })}
                />
              </label>
              <label>
                <span className="muted">{t("cards.back")}</span>
                <textarea
                  className="field"
                  rows={2}
                  value={d.back}
                  disabled={!d.keep}
                  onChange={(e) => edit(i, { back: e.target.value })}
                />
              </label>
            </div>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn btn-primary"
        disabled={!onInsert || chosen.length === 0}
        onClick={() => {
          onInsert?.(chosen.map(({ front, back }) => ({ front, back })));
          setDrafts((prev) => prev.map((d) => ({ ...d, keep: d.keep && isUsableDraft(d) })));
          setDone(true);
        }}
      >
        {t("assist.cardsInsert", { count: chosen.length })}
      </button>
    </div>
  );
}
