import { useState } from "react";
import { useTranslation } from "react-i18next";
import "./cardBlock.css";

type Props = {
  front: string;
  back: string;
  error: string | null;
};

export function CardBlock({ front, back, error }: Props) {
  const { t } = useTranslation();
  const [flipped, setFlipped] = useState(false);

  if (error) {
    return (
      <div className="tmn-card-block tmn-card-block--error">
        <div className="insight-chart-title">{t("cards.title")}</div>
        <p className="sync-error">{t("cards.invalid")}</p>
        <p className="muted">{t("cards.invalidHint")}</p>
      </div>
    );
  }

  return (
    <div
      className={`tmn-card-block${flipped ? " tmn-card-block--flipped" : ""}`}
      role="button"
      tabIndex={0}
      aria-label={flipped ? t("cards.showFront") : t("cards.showBack")}
      onClick={() => setFlipped((v) => !v)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setFlipped((v) => !v);
        }
      }}
    >
      <div className="tmn-card-block-header">
        <div className="insight-chart-title">{t("cards.title")}</div>
        <span className="muted">{flipped ? t("cards.back") : t("cards.front")}</span>
      </div>
      <div className="tmn-card-block-body">
        {flipped ? back || t("cards.emptyBack") : front}
      </div>
      <p className="muted tmn-card-block-hint">{t("cards.flipHint")}</p>
    </div>
  );
}
