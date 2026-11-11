/**
 * Shared chrome for every Relax game (#129): title, status slot, Pause,
 * Restart, How to play, Back. Pauses when the window loses focus or is
 * hidden; Escape closes the rules, then goes back to the hub.
 */
import { ArrowLeft, CircleHelp, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { IconBtn } from "../ui/IconBtn";
import { WinBurst } from "./WinBurst";

type Props = {
  title: string;
  status: string;
  /** Best result and streak for this game, already formatted (#154). */
  facts?: string;
  /** Bumped each time the game asks for a win moment; 0 = none yet. */
  burst?: number;
  howTo: string;
  showHowTo: boolean;
  onToggleHowTo: (open: boolean) => void;
  paused: boolean;
  onPausedChange: (paused: boolean) => void;
  onRestart: () => void;
  onBack: () => void;
  children: ReactNode;
};

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

export function GameFrame({
  title,
  status,
  facts,
  burst = 0,
  howTo,
  showHowTo,
  onToggleHowTo,
  paused,
  onPausedChange,
  onRestart,
  onBack,
  children,
}: Props) {
  const { t } = useTranslation();
  const latest = useRef({ showHowTo, onToggleHowTo, onPausedChange, onBack });
  latest.current = { showHowTo, onToggleHowTo, onPausedChange, onBack };

  useEffect(() => {
    const pause = () => latest.current.onPausedChange(true);
    const onVisibility = () => {
      if (document.hidden) pause();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      if (latest.current.showHowTo) latest.current.onToggleHowTo(false);
      else latest.current.onBack();
    };
    window.addEventListener("blur", pause);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("blur", pause);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="editor-pane sync-pane relax-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">{title}</div>
          {status ? (
            <span className="relax-status mono" aria-live="polite">
              {status}
            </span>
          ) : null}
          {facts ? <span className="relax-facts">{facts}</span> : null}
        </div>
        <div className="editor-toolbar-right">
          <IconBtn
            icon={paused ? Play : Pause}
            title={paused ? t("relax.resume") : t("relax.pause")}
            onClick={() => onPausedChange(!paused)}
          />
          <IconBtn
            icon={RotateCcw}
            title={t("relax.restart")}
            onClick={onRestart}
          />
          <IconBtn
            icon={CircleHelp}
            title={t("relax.howTo")}
            active={showHowTo}
            onClick={() => onToggleHowTo(!showHowTo)}
          />
          <IconBtn
            icon={ArrowLeft}
            flipInRtl
            title={t("relax.backToHub")}
            onClick={onBack}
          />
        </div>
      </div>
      <div className="relax-game-body">
        {showHowTo ? (
          <section className="sync-card relax-howto" aria-label={t("relax.howTo")}>
            <div className="insight-chart-title">{t("relax.howTo")}</div>
            <p className="relax-howto-text">{howTo}</p>
          </section>
        ) : null}
        <div className="relax-game-stage" data-paused={paused || undefined}>
          {children}
          {burst > 0 && !paused ? <WinBurst key={burst} /> : null}
          {paused ? (
            <div className="relax-paused">
              <div className="relax-paused-title">{t("relax.paused")}</div>
              <button
                type="button"
                className="btn btn-primary"
                autoFocus
                onClick={() => onPausedChange(false)}
              >
                {t("relax.resume")}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
