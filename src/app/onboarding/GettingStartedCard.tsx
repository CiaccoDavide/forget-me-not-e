import { useTranslation } from "react-i18next";
import {
  ONBOARDING_STEPS,
  type OnboardingProgress,
  type OnboardingStepId,
} from "./checklist";

type Props = {
  progress: OnboardingProgress;
  onDismiss: () => void;
  onStep: (id: OnboardingStepId) => void;
};

export function GettingStartedCard({ progress, onDismiss, onStep }: Props) {
  const { t } = useTranslation();
  return (
    <div
      className="sync-card getting-started-card"
      role="region"
      aria-label={t("onboarding.cardTitle")}
    >
      <div className="sync-row" style={{ justifyContent: "space-between", gap: "0.5rem" }}>
        <div className="insight-chart-title">{t("onboarding.cardTitle")}</div>
        <button type="button" className="btn btn-ghost" onClick={onDismiss}>
          {t("onboarding.dismiss")}
        </button>
      </div>
      <p className="muted" style={{ margin: "0.25rem 0 0.55rem", fontSize: "0.85rem" }}>
        {t("onboarding.cardHelp")}
      </p>
      <ul className="session-log-list">
        {ONBOARDING_STEPS.map((id) => {
          const done = progress[id];
          return (
            <li
              key={id}
              className="session-log-item"
              style={{
                display: "flex",
                gap: "0.5rem",
                alignItems: "center",
                flexWrap: "wrap",
              }}
            >
              <span aria-hidden="true">{done ? "✓" : "○"}</span>
              <span className={done ? "muted" : undefined}>
                {t(`onboarding.steps.${id}`)}
              </span>
              {!done ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "0.1rem 0.4rem", fontSize: "0.75rem" }}
                  onClick={() => onStep(id)}
                >
                  {t("onboarding.doStep")}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="muted" style={{ margin: "0.55rem 0 0", fontSize: "0.8rem" }}>
        {t("onboarding.modelsHint")}
      </p>
    </div>
  );
}
