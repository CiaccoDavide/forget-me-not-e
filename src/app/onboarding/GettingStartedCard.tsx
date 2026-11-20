import { useTranslation } from "react-i18next";
import { useFormFactor } from "../platform";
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
  const phone = useFormFactor() === "phone";
  // Phones have no keyboard: name the step by what it does (#196).
  const stepLabel = (id: OnboardingStepId) =>
    phone && id === "commands"
      ? t("onboarding.steps.commandsPhone")
      : t(`onboarding.steps.${id}`);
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
              className="session-log-item getting-started-step">
              <span aria-hidden="true">{done ? "✓" : "○"}</span>
              <span
                className={`getting-started-step-label${done ? " muted" : ""}`}
              >
                {stepLabel(id)}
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
