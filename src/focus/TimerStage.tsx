import { Hourglass, Timer, Watch } from "lucide-react";
import { useFormFactor } from "../app/platform";
import { useTranslation } from "react-i18next";
import { DurationFields } from "./DurationFields";
import { formatMs } from "./format";
import { LapList } from "./LapList";
import { progressRatio } from "./timerEngine";
import { FOCUS_PRESETS, type FocusTimer, type FocusTimerKind } from "./types";

type Props = {
  timer: FocusTimer;
  onPatch: (patch: Partial<FocusTimer>) => void;
  onKind: (kind: FocusTimerKind) => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  onLap: () => void;
  onClearLaps: () => void;
  onSkip: () => void;
  onAdjust: (deltaMs: number) => void;
  onApplyPreset: (presetId: string) => void;
  onSaveDefaults: () => void;
};

const R = 54;
const C = 2 * Math.PI * R;

export function TimerStage({
  timer,
  onPatch,
  onKind,
  onStart,
  onPause,
  onResume,
  onReset,
  onLap,
  onClearLaps,
  onSkip,
  onAdjust,
  onApplyPreset,
  onSaveDefaults,
}: Props) {
  const { t } = useTranslation();
  const phone = useFormFactor() === "phone";
  const ratio = progressRatio(timer);
  const canResume =
    !timer.running &&
    timer.kind !== "stopwatch" &&
    timer.phase !== "idle" &&
    timer.displayMs > 0 &&
    timer.displayMs <
      (timer.phase === "break"
        ? timer.breakMs
        : timer.kind === "countdown"
          ? timer.targetMs
          : timer.workMs);
  const canResumeStopwatch =
    !timer.running &&
    timer.kind === "stopwatch" &&
    timer.elapsedMs > 0;

  const phaseLabel =
    timer.kind === "stopwatch"
      ? timer.running
        ? t("focus.stopwatchRunning")
        : t("focus.stopwatch")
      : timer.phase === "work"
        ? timer.kind === "pomodoro"
          ? t("focus.focusPhase")
          : t("focus.countingDown")
        : timer.phase === "break"
          ? t("focus.break")
          : t("focus.readyPhase");

  const stroke =
    ratio == null ? 0 : Math.max(0, Math.min(C, C * (1 - ratio)));

  return (
    <div className="focus-stage">
      <div className="focus-stage-top">
        <input
          className="field focus-timer-label"
          value={timer.label}
          placeholder={t("focus.timerLabelPlaceholder")}
          disabled={timer.running}
          onChange={(e) => onPatch({ label: e.target.value })}
        />
        {timer.notePath && (
          <span className="muted mono focus-linked-note" title={timer.notePath}>
            {timer.notePath}
          </span>
        )}
      </div>

      <div
        className="segmented focus-modes"
        role="tablist"
        aria-label={t("focus.timerMode")}
      >
        {(
          [
            ["pomodoro", t("focus.pomodoro"), Timer],
            ["countdown", t("focus.countdown"), Hourglass],
            ["stopwatch", t("focus.stopwatch"), Watch],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={timer.kind === id}
            className={timer.kind === id ? "active" : ""}
            title={label}
            aria-label={label}
            disabled={timer.running}
            onClick={() => onKind(id)}
          >
            <Icon size={14} strokeWidth={1.75} aria-hidden />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div
        className={`focus-ring-wrap${timer.running ? " is-running" : ""}`}
        aria-live="polite">
        {ratio != null && (
          <svg className="focus-ring" viewBox="0 0 128 128" aria-hidden>
            <circle
              className="focus-ring-track"
              cx="64"
              cy="64"
              r={R}
              fill="none"
            />
            <circle
              className="focus-ring-progress"
              cx="64"
              cy="64"
              r={R}
              fill="none"
              strokeDasharray={C}
              strokeDashoffset={stroke}
              transform="rotate(-90 64 64)"
            />
          </svg>
        )}
        <div className="focus-display mono">
          {formatMs(timer.displayMs, {
            showMs: timer.kind === "stopwatch",
          })}
        </div>
      </div>

      <div className="focus-phase">
        {phaseLabel}
        {timer.kind === "pomodoro" && timer.cycleCount > 0 && (
          <span className="muted">
            {" "}
            · {t("focus.cycles", { count: timer.cycleCount })}
          </span>
        )}
        {timer.isPrimary && (
          <span className="focus-badge-pill tmn-ms-sm">
            {/* No tray on phones (#200). */}
            {phone ? t("focus.primaryShort") : t("focus.primary")}
          </span>
        )}
      </div>

      <div className="focus-controls">
        {!timer.running ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (canResume || canResumeStopwatch) onResume();
              else onStart();
            }}
          >
            {canResume || canResumeStopwatch
              ? t("common.resume")
              : t("common.start")}
          </button>
        ) : (
          <button type="button" className="btn" onClick={onPause}>
            {t("common.pause")}
          </button>
        )}
        {timer.kind === "stopwatch" && (
          <button
            type="button"
            className="btn"
            disabled={!timer.running && timer.displayMs === 0}
            onClick={onLap}
          >
            {t("focus.lap")}
          </button>
        )}
        {timer.kind === "pomodoro" && timer.running && (
          <button type="button" className="btn" onClick={onSkip}>
            {t("focus.skipPhase")}
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={onReset}>
          {t("common.reset")}
        </button>
      </div>

      {timer.kind !== "stopwatch" && (
        <>
          <div className="focus-presets" role="group" aria-label={t("focus.presets")}>
            {FOCUS_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="btn btn-ghost focus-preset-btn"
                disabled={timer.running}
                onClick={() => onApplyPreset(p.id)}
              >
                {t(p.labelKey)}
              </button>
            ))}
          </div>
          <div className="focus-prefs">
            {timer.kind === "pomodoro" && (
              <>
                <DurationFields
                  label={t("focus.workDuration")}
                  ms={timer.workMs}
                  disabled={timer.running}
                  onChange={(workMs) => onPatch({ workMs })}
                />
                <DurationFields
                  label={t("focus.breakDuration")}
                  ms={timer.breakMs}
                  disabled={timer.running}
                  onChange={(breakMs) => onPatch({ breakMs })}
                />
              </>
            )}
            {timer.kind === "countdown" && (
              <DurationFields
                label={t("focus.countdownDuration")}
                ms={timer.targetMs}
                disabled={timer.running}
                onChange={(targetMs) => onPatch({ targetMs })}
              />
            )}
          </div>
          <div className="focus-nudge">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={timer.running}
              onClick={() => onAdjust(-60_000)}
            >
              −1m
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={timer.running}
              onClick={() => onAdjust(60_000)}
            >
              +1m
            </button>
            <button
              type="button"
              className="btn"
              disabled={timer.running}
              onClick={onSaveDefaults}
            >
              {t("focus.saveDefaults")}
            </button>
          </div>
        </>
      )}

      {timer.kind === "stopwatch" && (
        <LapList laps={timer.laps} onClear={onClearLaps} />
      )}
    </div>
  );
}
