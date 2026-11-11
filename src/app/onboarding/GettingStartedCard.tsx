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
      className="tmn-card getting-started-card"
      role="region"
      aria-label={t("onboarding.cardTitle")}
    >
      <div className="tmn-form-row tmn-row-between tmn-gap-3">
        <div className="tmn-section-title">{t("onboarding.cardTitle")}</div>
        <button type="button" className="btn btn-ghost" onClick={onDismiss}>
          {t("onboarding.dismiss")}
        </button>
      </div>
      <p className="muted tmn-lead tmn-text-md">
        {t("onboarding.cardHelp")}
      </p>
      <ul className="session-log-list">
        {ONBOARDING_STEPS.map((id) => {
          const done = progress[id];
          return (
            <li
              key={id}
              className="session-log-item tmn-row-wrap tmn-gap-3 tmn-items-center">
              <span aria-hidden="true">{done ? "✓" : "○"}</span>
              <span className={done ? "muted" : undefined}>
                {t(`onboarding.steps.${id}`)}
              </span>
              {!done ? (
                <button
                  type="button"
                  className="btn btn-ghost tmn-chip-mini"
                  onClick={() => onStep(id)}
                >
                  {t("onboarding.doStep")}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="muted tmn-mt tmn-text-sm">
        {t("onboarding.modelsHint")}
      </p>
    </div>
  );
}
