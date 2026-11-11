/** Non-modal "Relax for the break?" offer when a pomodoro break starts (#129). */
import { Coffee, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { readRelaxState } from "./api";
import {
  FOCUS_BREAK_EVENT,
  setAcceptedBreak,
  type FocusBreakDetail,
} from "./breakOffer";
import "./relax.css";

type Props = {
  /** Already in Relax: no offer needed. */
  inRelax: boolean;
  onOpenRelax: () => void;
};

export function RelaxBreakOffer({ inRelax, onOpenRelax }: Props) {
  const { t } = useTranslation();
  const [endsAtMs, setEndsAtMs] = useState<number | null>(null);

  useEffect(() => {
    const onBreak = (e: Event) => {
      const detail = (e as CustomEvent<FocusBreakDetail>).detail;
      if (!detail || !(detail.endsAtMs > Date.now())) return;
      void readRelaxState().then((state) => {
        if (state.prefs.offerOnBreak) setEndsAtMs(detail.endsAtMs);
      });
    };
    window.addEventListener(FOCUS_BREAK_EVENT, onBreak);
    return () => window.removeEventListener(FOCUS_BREAK_EVENT, onBreak);
  }, []);

  // The offer expires with the break.
  useEffect(() => {
    if (endsAtMs == null) return;
    const id = window.setTimeout(
      () => setEndsAtMs(null),
      Math.max(0, endsAtMs - Date.now()),
    );
    return () => window.clearTimeout(id);
  }, [endsAtMs]);

  if (endsAtMs == null || inRelax) return null;
  return (
    <div className="relax-break-offer" role="status">
      <Coffee size={16} aria-hidden />
      <span>{t("relax.breakOfferTitle")}</span>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          setAcceptedBreak(endsAtMs);
          setEndsAtMs(null);
          onOpenRelax();
        }}
      >
        {t("relax.breakOfferOpen")}
      </button>
      <button
        type="button"
        className="btn btn-ghost relax-break-dismiss"
        aria-label={t("common.dismiss")}
        title={t("common.dismiss")}
        onClick={() => setEndsAtMs(null)}
      >
        <X size={14} aria-hidden />
      </button>
    </div>
  );
}
