/** Fun fact of the day card (#130), shown in Relax and on the Morning brief. */
import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { readAloudPlayer } from "../tts/player";
import { startReadAloud } from "../tts/ReadAloudBar";
import { factForDay, factToMarkdown, loadFunFacts, type FunFact } from "./facts";
import "./funfact.css";

type Props = {
  dayKey: string;
  mutedCategories: string[];
  onMutedChange: (next: string[]) => void;
  onInsertIntoDaily: (markdown: string) => Promise<void>;
  /** Today's official fact (offset 0), for Read aloud of the whole brief. */
  onTodayFact?: (fact: FunFact | null) => void;
  onNeedReadAloudVoice?: () => void;
  onError?: (message: string) => void;
  onOk?: (message: string) => void;
};

export function FunFactCard({
  dayKey,
  mutedCategories,
  onMutedChange,
  onInsertIntoDaily,
  onTodayFact,
  onNeedReadAloudVoice,
  onError,
  onOk,
}: Props) {
  const { t, i18n } = useTranslation();
  const [facts, setFacts] = useState<FunFact[] | null>(null);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    let alive = true;
    loadFunFacts()
      .then((list) => {
        if (alive) setFacts(list);
      })
      .catch(() => {
        if (alive) setFacts([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  const today = useMemo(
    () => (facts ? factForDay(facts, dayKey, mutedCategories) : null),
    [facts, dayKey, mutedCategories],
  );
  const fact = useMemo(
    () => (facts ? factForDay(facts, dayKey, mutedCategories, offset) : null),
    [facts, dayKey, mutedCategories, offset],
  );

  useEffect(() => {
    onTodayFact?.(today);
  }, [today, onTodayFact]);

  if (!facts) return <p className="muted funfact-text">{t("common.loading")}</p>;
  if (!fact) return null;

  const category = t(`funfact.categories.${fact.category}`, {
    defaultValue: fact.category,
  });
  const english = (i18n.resolvedLanguage ?? i18n.language ?? "en").startsWith("en");

  return (
    <div className="funfact">
      <p className="funfact-text" lang="en">
        {fact.text}
      </p>
      <p className="funfact-meta muted">
        <span className="funfact-category">{category}</span>
        <button
          type="button"
          className="funfact-source"
          onClick={() => void openUrl(fact.source.url).catch(() => {})}
        >
          {t("funfact.source", { title: fact.source.title })}
        </button>
      </p>
      {!english ? <p className="funfact-note muted">{t("funfact.englishOnly")}</p> : null}
      <div className="funfact-actions">
        <button type="button" className="btn" onClick={() => setOffset((n) => n + 1)}>
          {t("funfact.another")}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() =>
            void navigator.clipboard
              .writeText(fact.text)
              .then(() => onOk?.(t("funfact.copied")))
              .catch(() => {})
          }
        >
          {t("funfact.copy")}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() =>
            void onInsertIntoDaily(factToMarkdown(fact, t("funfact.heading"))).catch(
              (err) => onError?.(err instanceof Error ? err.message : String(err)),
            )
          }
        >
          {t("funfact.saveToNote")}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() =>
            void startReadAloud(fact.text, "note").then((ok) => {
              if (ok) return;
              const err = readAloudPlayer.snapshot().error;
              if (err === "no-voice" || err === "sidecar-missing") {
                onNeedReadAloudVoice?.();
                onError?.(t("readAloud.needVoice"));
              }
            })
          }
        >
          {t("funfact.readAloud")}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            setOffset(0);
            onMutedChange([...new Set([...mutedCategories, fact.category])]);
          }}
        >
          {t("funfact.muteCategory", { category })}
        </button>
        {mutedCategories.length > 0 ? (
          <button type="button" className="btn btn-ghost" onClick={() => onMutedChange([])}>
            {t("funfact.unmuteAll")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
