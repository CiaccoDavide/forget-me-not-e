import { sendNotification } from "@tauri-apps/plugin-notification";
import { announceFocusBreak } from "../relax/breakOffer";
import { ArrowLeft } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  appendFocusSession,
  clearFocusEnd,
  getAppConfig,
  setFocusEnd,
  setFocusPrefs,
  setTrayTooltip,
} from "../app/config";
import {
  ensureNotificationPermission,
  notificationPermission,
  isQuietHours,
} from "../tasks/notifications";
import { IconBtn } from "../ui/IconBtn";
import { useFormFactor } from "../app/platform";
import { AlarmsSection } from "./AlarmsSection";
import { formatTrayLeft, msToMinutesRounded } from "./format";
import { TimerList } from "./TimerList";
import { TimerStage } from "./TimerStage";
import {
  adjustTargetMs,
  applyDuration,
  clearLaps,
  createTimer,
  ensurePrimary,
  pauseTimer,
  pushLap,
  resetTimer,
  resumeTimer,
  setPrimary,
  startStopwatch,
  startTimedPhase,
  tickStopwatch,
  tickTimed,
  withKind,
} from "./timerEngine";
import {
  playFocusEndChime,
  playFocusStartChime,
  startFocusAmbient,
  stopFocusAmbient,
} from "./focusAudio";
import { registerFocusControl } from "./focusController";
import {
  DEFAULT_FOCUS,
  FOCUS_PRESETS,
  type FocusDefaults,
  type FocusLaunch,
  type FocusLaunchAction,
  type FocusTimer,
  type FocusTimerKind,
} from "./types";

export type { FocusLaunch } from "./types";

export type LinkedTaskCompleteInfo = {
  notePath: string;
  lineIndex: number;
  elapsedMs: number;
};

type Props = {
  onClose: () => void;
  /** Fired in-session when a work/countdown phase ends on a linked checklist line. */
  onLinkedTaskComplete?: (info: LinkedTaskCompleteInfo) => void;
} & FocusLaunch;

function launchMs(opts: FocusLaunch): number | null {
  if (opts.targetMs != null && Number.isFinite(opts.targetMs)) {
    return Math.max(1000, opts.targetMs);
  }
  if (opts.initialMs != null && Number.isFinite(opts.initialMs)) {
    return Math.max(1000, opts.initialMs);
  }
  if (opts.initialMinutes != null && Number.isFinite(opts.initialMinutes)) {
    return Math.max(1000, opts.initialMinutes * 60_000);
  }
  return null;
}

function resolveLaunchAction(opts: FocusLaunch): FocusLaunchAction | null {
  if (opts.action) return opts.action;
  if (opts.autoStartCountdown) return "start_countdown";
  return null;
}

/** Case-insensitive label match; empty → primary. */
function resolveTimerId(
  list: FocusTimer[],
  label?: string | null,
): string | null {
  const q = label?.trim().toLowerCase();
  if (!q) {
    return list.find((tm) => tm.isPrimary)?.id ?? list[0]?.id ?? null;
  }
  const exact = list.find((tm) => tm.label.trim().toLowerCase() === q);
  if (exact) return exact.id;
  const partial = list.find((tm) =>
    tm.label.trim().toLowerCase().includes(q),
  );
  return partial?.id ?? null;
}

export function FocusPanel({
  onClose,
  initialMinutes,
  initialMs,
  linkedNotePath = null,
  linkedLineIndex = null,
  autoStartCountdown = false,
  action,
  kind: launchKind,
  workMs: launchWorkMs,
  breakMs: launchBreakMs,
  targetMs: launchTargetMs,
  label: launchLabel = null,
  onLinkedTaskComplete,
}: Props) {
  const { t } = useTranslation();
  const phone = useFormFactor() === "phone";
  const defaultsRef = useRef<FocusDefaults>({ ...DEFAULT_FOCUS });
  const [timers, setTimers] = useState<FocusTimer[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const sessionLogRef = useRef(true);
  const soundsEnabledRef = useRef(true);
  const ambientEnabledRef = useRef(false);
  const timersRef = useRef(timers);
  timersRef.current = timers;
  const autoStartedRef = useRef(false);
  const brand = t("common.brand");

  const maybeStartChime = useCallback(() => {
    if (!soundsEnabledRef.current || isQuietHours()) return;
    void playFocusStartChime();
  }, []);

  const maybeEndChime = useCallback(() => {
    if (!soundsEnabledRef.current || isQuietHours()) return;
    void playFocusEndChime();
  }, []);

  const selected =
    timers.find((x) => x.id === selectedId) ?? timers[0] ?? null;

  const syncPrimaryOs = useCallback(
    async (list: FocusTimer[]) => {
      const primary = list.find((x) => x.isPrimary);
      if (
        !primary ||
        !primary.running ||
        primary.kind === "stopwatch" ||
        primary.endAtMs == null
      ) {
        await clearFocusEnd();
        await setTrayTooltip(brand);
        try {
          const { scheduleFocusPhaseEnd } = await import(
            "../tasks/scheduleNotifications"
          );
          await scheduleFocusPhaseEnd({ endAtMs: null, label: "" });
        } catch {
          /* desktop / plugin */
        }
        return;
      }
      const label =
        primary.phase === "break"
          ? t("focus.focusBreak")
          : primary.kind === "countdown"
            ? primary.label.trim() || t("focus.countdown")
            : primary.label.trim() || t("focus.focusPhase");
      const left = Math.max(0, primary.endAtMs - Date.now());
      await setFocusEnd({
        endAtMs: primary.endAtMs,
        label,
        notePath: primary.notePath,
      });
      await setTrayTooltip(`${label} ${formatTrayLeft(left)}`);
      try {
        const { scheduleFocusPhaseEnd } = await import(
          "../tasks/scheduleNotifications"
        );
        await scheduleFocusPhaseEnd({
          endAtMs: primary.endAtMs,
          label,
          notePath: primary.notePath,
        });
      } catch {
        /* desktop / plugin */
      }
    },
    [brand, t],
  );

  const updateTimers = useCallback(
    (updater: (prev: FocusTimer[]) => FocusTimer[], syncOs = true) => {
      setTimers((prev) => {
        const next = ensurePrimary(updater(prev));
        if (syncOs) {
          void syncPrimaryOs(next);
        }
        return next;
      });
    },
    [syncPrimaryOs],
  );

  const patchTimer = useCallback(
    (id: string, patch: Partial<FocusTimer>) => {
      updateTimers((prev) =>
        prev.map((tm) => {
          if (tm.id !== id) return tm;
          if (tm.running && (patch.workMs || patch.breakMs || patch.targetMs)) {
            return { ...tm, label: patch.label ?? tm.label };
          }
          let next = { ...tm, ...patch };
          if (
            patch.workMs != null ||
            patch.breakMs != null ||
            patch.targetMs != null
          ) {
            next = applyDuration(tm, {
              workMs: patch.workMs,
              breakMs: patch.breakMs,
              targetMs: patch.targetMs,
            });
            if (patch.label != null) next.label = patch.label;
          }
          return next;
        }),
      );
    },
    [updateTimers],
  );

  useEffect(() => {
    let cancelled = false;
    void getAppConfig()
      .then((c) => {
        if (cancelled) return;
        sessionLogRef.current = c.focusSessionLog;
        soundsEnabledRef.current = c.focusSoundsEnabled !== false;
        ambientEnabledRef.current = c.focusAmbientEnabled === true;
        const defaults: FocusDefaults = {
          workMs: c.focusWorkMinutes * 60_000,
          breakMs: c.focusBreakMinutes * 60_000,
          countdownMs: c.focusCountdownMinutes * 60_000,
        };
        defaultsRef.current = defaults;
        const ms = launchMs({ initialMinutes, initialMs });
        const first =
          ms != null
            ? createTimer(
                {
                  kind: "countdown",
                  targetMs: ms,
                  notePath: linkedNotePath,
                  linkedLineIndex: linkedLineIndex ?? null,
                  isPrimary: true,
                  label: linkedNotePath
                    ? linkedNotePath.split(/[/\\]/).pop() ?? ""
                    : t("focus.countdown"),
                },
                defaults,
              )
            : createTimer(
                {
                  kind: "pomodoro",
                  notePath: linkedNotePath,
                  linkedLineIndex: linkedLineIndex ?? null,
                  isPrimary: true,
                  label: t("focus.pomodoro"),
                },
                defaults,
              );
        setTimers([first]);
        setSelectedId(first.id);
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        const first = createTimer({ isPrimary: true, label: t("focus.pomodoro") });
        setTimers([first]);
        setSelectedId(first.id);
        setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [initialMinutes, initialMs, linkedNotePath, linkedLineIndex, t]);

  const logSession = useCallback(async (modeName: string, minutes: number, notePath: string | null) => {
    if (!sessionLogRef.current) return;
    try {
      await appendFocusSession({ mode: modeName, minutes, notePath });
    } catch {
      /* vault may be closed */
    }
  }, []);

  const notifyComplete = useCallback(
    async (title: string, body: string) => {
      maybeEndChime();
      if (isQuietHours()) {
        setStatus(t("notifications.phaseCompleteQuiet"));
        return;
      }
      // The phase just ended on its own: check, don't prompt (#202).
      const ok = await notificationPermission.has();
      if (!ok) {
        setStatus(t("notifications.phaseCompleteBlocked"));
        return;
      }
      sendNotification({ title, body });
      setStatus(title);
    },
    [maybeEndChime, t],
  );

  const offerLinkedTask = useCallback(
    (timer: FocusTimer, elapsedMs: number) => {
      if (
        !onLinkedTaskComplete ||
        !timer.notePath ||
        timer.linkedLineIndex == null ||
        timer.linkedLineIndex < 0
      ) {
        return;
      }
      onLinkedTaskComplete({
        notePath: timer.notePath,
        lineIndex: timer.linkedLineIndex,
        elapsedMs,
      });
    },
    [onLinkedTaskComplete],
  );

  const handlePhaseComplete = useCallback(
    (timer: FocusTimer): FocusTimer => {
      if (timer.kind === "pomodoro") {
        if (timer.phase === "work") {
          void logSession(
            "pomodoro",
            msToMinutesRounded(timer.workMs),
            timer.notePath,
          );
          void notifyComplete(
            t("notifications.pomodoroComplete"),
            t("notifications.timeForBreak"),
          );
          offerLinkedTask(timer, timer.workMs);
          const next = startTimedPhase(
            { ...timer, cycleCount: timer.cycleCount + 1 },
            "break",
            Date.now(),
          );
          if (next.endAtMs != null) announceFocusBreak(next.endAtMs);
          return next;
        }
        void notifyComplete(
          t("notifications.breakOver"),
          t("notifications.readyForFocus"),
        );
        return {
          ...resetTimer(timer),
          cycleCount: timer.cycleCount,
          displayMs: timer.workMs,
        };
      }
      if (timer.kind === "countdown") {
        void logSession(
          "countdown",
          msToMinutesRounded(timer.targetMs),
          timer.notePath,
        );
        void notifyComplete(
          t("notifications.countdownFinished"),
          t("notifications.timerReachedZero"),
        );
        offerLinkedTask(timer, timer.targetMs);
        return resetTimer(timer);
      }
      return timer;
    },
    [logSession, notifyComplete, offerLinkedTask, t],
  );

  // Global tick for all running timers (~30fps so stopwatch ms stay smooth)
  useEffect(() => {
    if (!ready) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      let changed = false;
      let needOs = false;
      const next = timersRef.current.map((tm) => {
        if (!tm.running) return tm;
        if (tm.kind === "stopwatch") {
          changed = true;
          return tickStopwatch(tm, now);
        }
        const { timer, completed } = tickTimed(tm, now);
        if (completed) {
          changed = true;
          needOs = true;
          return handlePhaseComplete(timer);
        }
        if (timer.displayMs !== tm.displayMs) {
          changed = true;
          if (tm.isPrimary && Math.floor(timer.displayMs / 1000) % 5 === 0) {
            needOs = true;
          }
          return timer;
        }
        return tm;
      });
      if (changed) {
        const ensured = ensurePrimary(next);
        timersRef.current = ensured;
        setTimers(ensured);
        if (needOs) void syncPrimaryOs(ensured);
        else {
          const primary = ensured.find((x) => x.isPrimary);
          if (
            primary?.running &&
            primary.kind !== "stopwatch" &&
            primary.endAtMs != null &&
            Math.floor(primary.displayMs / 1000) % 5 === 0
          ) {
            const label =
              primary.phase === "break"
                ? t("focus.focusBreak")
                : primary.label.trim() ||
                  (primary.kind === "countdown"
                    ? t("focus.countdown")
                    : t("focus.focusPhase"));
            void setTrayTooltip(
              `${label} ${formatTrayLeft(primary.displayMs)}`,
            );
          }
        }
      }
    }, 32);
    return () => window.clearInterval(id);
  }, [ready, handlePhaseComplete, syncPrimaryOs, t]);

  const mapPrimary = useCallback(
    (fn: (tm: FocusTimer) => FocusTimer, syncOs = true) => {
      updateTimers(
        (prev) => prev.map((tm) => (tm.isPrimary ? fn(tm) : tm)),
        syncOs,
      );
    },
    [updateTimers],
  );

  const mapByLabel = useCallback(
    (
      label: string | null | undefined,
      fn: (tm: FocusTimer) => FocusTimer,
      syncOs = true,
    ) => {
      updateTimers((prev) => {
        const id = resolveTimerId(prev, label);
        if (!id) return prev;
        setSelectedId(id);
        return prev.map((tm) => (tm.id === id ? fn(tm) : tm));
      }, syncOs);
    },
    [updateTimers],
  );

  const apiStartCountdown = useCallback(
    (ms: number, notePath?: string | null, lineIndex?: number | null) => {
      const dur = Math.max(1000, ms);
      const now = Date.now();
      maybeStartChime();
      updateTimers((prev) =>
        prev.map((tm) => {
          if (!tm.isPrimary) return tm;
          const nextPath = notePath !== undefined ? notePath : tm.notePath;
          const nextLine =
            notePath !== undefined
              ? (lineIndex ?? null)
              : lineIndex !== undefined
                ? lineIndex
                : tm.linkedLineIndex;
          return startTimedPhase(
            {
              ...resetTimer({
                ...tm,
                kind: "countdown",
                targetMs: dur,
                notePath: nextPath,
                linkedLineIndex: nextLine,
              }),
              kind: "countdown",
              targetMs: dur,
              notePath: nextPath,
              linkedLineIndex: nextLine,
              displayMs: dur,
            },
            "work",
            now,
          );
        }),
      );
    },
    [maybeStartChime, updateTimers],
  );

  const apiStartPomodoro = useCallback(
    (workMs?: number, breakMs?: number) => {
      const now = Date.now();
      const defaults = defaultsRef.current;
      maybeStartChime();
      updateTimers((prev) =>
        prev.map((tm) => {
          if (!tm.isPrimary) return tm;
          const next = applyDuration(
            { ...tm, kind: "pomodoro" },
            {
              workMs: workMs ?? tm.workMs ?? defaults.workMs,
              breakMs: breakMs ?? tm.breakMs ?? defaults.breakMs,
            },
          );
          return startTimedPhase({ ...next, kind: "pomodoro" }, "work", now);
        }),
      );
    },
    [maybeStartChime, updateTimers],
  );

  const apiStartStopwatch = useCallback(() => {
    const now = Date.now();
    maybeStartChime();
    updateTimers((prev) =>
      prev.map((tm) =>
        tm.isPrimary
          ? startStopwatch(
              { ...resetTimer({ ...tm, kind: "stopwatch" }), kind: "stopwatch" },
              now,
            )
          : tm,
      ),
    );
  }, [maybeStartChime, updateTimers]);

  const apiPausePrimary = useCallback(() => {
    mapPrimary((tm) => pauseTimer(tm, Date.now()));
  }, [mapPrimary]);

  const apiResumePrimary = useCallback(() => {
    maybeStartChime();
    mapPrimary((tm) => resumeTimer(tm, Date.now()));
  }, [mapPrimary, maybeStartChime]);

  const apiResetPrimary = useCallback(() => {
    mapPrimary((tm) => resetTimer(tm));
  }, [mapPrimary]);

  const apiPauseByLabel = useCallback(
    (label?: string | null) => {
      mapByLabel(label, (tm) => pauseTimer(tm, Date.now()));
    },
    [mapByLabel],
  );

  const apiResumeByLabel = useCallback(
    (label?: string | null) => {
      maybeStartChime();
      mapByLabel(label, (tm) => resumeTimer(tm, Date.now()));
    },
    [mapByLabel, maybeStartChime],
  );

  const apiResetByLabel = useCallback(
    (label?: string | null) => {
      mapByLabel(label, (tm) => resetTimer(tm));
    },
    [mapByLabel],
  );

  const apiAddTimer = useCallback(
    (
      kind: FocusTimerKind,
      opts?: {
        targetMs?: number;
        workMs?: number;
        breakMs?: number;
        label?: string | null;
      },
    ) => {
      updateTimers((prev) => {
        const custom = opts?.label?.trim();
        const tm = createTimer(
          {
            kind,
            targetMs: opts?.targetMs,
            workMs: opts?.workMs,
            breakMs: opts?.breakMs,
            label: custom || t("focus.timerN", { n: prev.length + 1 }),
            isPrimary: false,
          },
          defaultsRef.current,
        );
        setSelectedId(tm.id);
        return [...prev, tm];
      }, false);
    },
    [t, updateTimers],
  );

  useEffect(() => {
    if (!ready) return;
    return registerFocusControl({
      startCountdown: apiStartCountdown,
      startPomodoro: apiStartPomodoro,
      startStopwatch: apiStartStopwatch,
      pausePrimary: apiPausePrimary,
      resumePrimary: apiResumePrimary,
      resetPrimary: apiResetPrimary,
      pauseByLabel: apiPauseByLabel,
      resumeByLabel: apiResumeByLabel,
      resetByLabel: apiResetByLabel,
      addTimer: apiAddTimer,
    });
  }, [
    ready,
    apiStartCountdown,
    apiStartPomodoro,
    apiStartStopwatch,
    apiPausePrimary,
    apiResumePrimary,
    apiResetPrimary,
    apiPauseByLabel,
    apiResumeByLabel,
    apiResetByLabel,
    apiAddTimer,
  ]);

  // Ambient bed while any timer is running.
  useEffect(() => {
    if (!ready) return;
    const anyRunning = timers.some((tm) => tm.running);
    if (anyRunning && ambientEnabledRef.current && !isQuietHours()) {
      void startFocusAmbient();
    } else {
      stopFocusAmbient();
    }
  }, [ready, timers]);

  useEffect(
    () => () => {
      stopFocusAmbient();
    },
    [],
  );

  useEffect(() => {
    if (!ready || autoStartedRef.current) return;
    const launchAction = resolveLaunchAction({
      action,
      autoStartCountdown,
    });
    if (!launchAction) return;
    autoStartedRef.current = true;
    const ms = launchMs({
      initialMinutes,
      initialMs,
      targetMs: launchTargetMs,
    });
    switch (launchAction) {
      case "start_countdown":
        apiStartCountdown(
          ms ?? defaultsRef.current.countdownMs,
          linkedNotePath,
          linkedLineIndex ?? null,
        );
        break;
      case "start_pomodoro":
        apiStartPomodoro(launchWorkMs, launchBreakMs);
        break;
      case "start_stopwatch":
        apiStartStopwatch();
        break;
      case "pause_primary":
        apiPauseByLabel(launchLabel);
        break;
      case "resume_primary":
        apiResumeByLabel(launchLabel);
        break;
      case "reset_primary":
        apiResetByLabel(launchLabel);
        break;
      case "add_timer":
        apiAddTimer(launchKind ?? "countdown", {
          targetMs: ms ?? undefined,
          workMs: launchWorkMs,
          breakMs: launchBreakMs,
          label: launchLabel,
        });
        break;
      default:
        break;
    }
  }, [
    ready,
    action,
    autoStartCountdown,
    initialMinutes,
    initialMs,
    linkedNotePath,
    linkedLineIndex,
    launchKind,
    launchWorkMs,
    launchBreakMs,
    launchTargetMs,
    launchLabel,
    apiStartCountdown,
    apiStartPomodoro,
    apiStartStopwatch,
    apiPauseByLabel,
    apiResumeByLabel,
    apiResetByLabel,
    apiAddTimer,
  ]);

  useEffect(
    () => () => {
      void setTrayTooltip(brand);
      // Keep focus-end so headless agent can notify after Quit.
    },
    [brand],
  );

  const mapSelected = (fn: (tm: FocusTimer) => FocusTimer, syncOs = true) => {
    if (!selected) return;
    updateTimers(
      (prev) => prev.map((tm) => (tm.id === selected.id ? fn(tm) : tm)),
      syncOs,
    );
  };

  const onStart = () => {
    if (!selected) return;
    setStatus(null);
    // In context: the timer will notify when it ends (#202).
    void ensureNotificationPermission();
    maybeStartChime();
    const now = Date.now();
    mapSelected((tm) => {
      if (tm.kind === "stopwatch") return startStopwatch(tm, now);
      return startTimedPhase(tm, "work", now);
    });
  };

  const onPause = () => {
    mapSelected((tm) => pauseTimer(tm, Date.now()));
  };

  const onResume = () => {
    setStatus(null);
    maybeStartChime();
    mapSelected((tm) => resumeTimer(tm, Date.now()));
  };

  const onReset = () => {
    mapSelected((tm) => resetTimer(tm));
  };

  const onSkip = () => {
    if (!selected || selected.kind !== "pomodoro" || !selected.running) return;
    mapSelected((tm) => {
      const paused = pauseTimer(tm, Date.now());
      if (paused.phase === "work") {
        void logSession(
          "pomodoro",
          msToMinutesRounded(paused.workMs),
          paused.notePath,
        );
        return startTimedPhase(
          { ...paused, cycleCount: paused.cycleCount + 1 },
          "break",
          Date.now(),
        );
      }
      return {
        ...resetTimer(paused),
        cycleCount: paused.cycleCount,
        displayMs: paused.workMs,
      };
    });
  };

  const onSaveDefaults = async () => {
    if (!selected || selected.kind === "stopwatch") return;
    try {
      const workMinutes = msToMinutesRounded(selected.workMs);
      const breakMinutes = msToMinutesRounded(selected.breakMs);
      const countdownMinutes = msToMinutesRounded(selected.targetMs);
      await setFocusPrefs({ workMinutes, breakMinutes, countdownMinutes });
      defaultsRef.current = {
        workMs: workMinutes * 60_000,
        breakMs: breakMinutes * 60_000,
        countdownMs: countdownMinutes * 60_000,
      };
      setStatus(t("focus.prefsSaved"));
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    }
  };

  const onApplyPreset = (presetId: string) => {
    const preset = FOCUS_PRESETS.find((p) => p.id === presetId);
    if (!preset || !selected) return;
    if ("workMs" in preset && preset.workMs) {
      mapSelected((tm) =>
        applyDuration(
          { ...tm, kind: "pomodoro" },
          { workMs: preset.workMs, breakMs: preset.breakMs },
        ),
      );
      return;
    }
    if ("targetMs" in preset) {
      mapSelected((tm) => {
        if (tm.kind === "pomodoro") {
          return applyDuration(tm, { workMs: preset.targetMs });
        }
        return applyDuration(
          { ...tm, kind: "countdown" },
          { targetMs: preset.targetMs },
        );
      });
    }
  };

  const headerNote = useMemo(() => {
    const notes = timers.map((x) => x.notePath).filter(Boolean);
    return linkedNotePath || notes[0] || null;
  }, [timers, linkedNotePath]);

  if (!ready || !selected) {
    return (
      <div className="editor-pane tmn-pane focus-pane">
        <div className="editor-toolbar">
          <div className="editor-toolbar-left">
            <div className="editor-title">{t("common.focus")}</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="editor-pane tmn-pane focus-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">{t("common.focus")}</div>
          {headerNote && (
            <span className="muted mono tmn-text-xs">
              {headerNote}
            </span>
          )}
        </div>
        <div className="editor-toolbar-right">
          <IconBtn
            icon={ArrowLeft} flipInRtl
            title={t("common.backToNotes")}
            onClick={onClose}
          />
        </div>
      </div>

      <div className="focus-body">
        <div className="focus-layout">
          <TimerList
            timers={timers}
            selectedId={selected.id}
            onSelect={setSelectedId}
            onAdd={() => {
              updateTimers((prev) => {
                const tm = createTimer(
                  {
                    kind: "countdown",
                    label: t("focus.timerN", { n: prev.length + 1 }),
                    isPrimary: false,
                  },
                  defaultsRef.current,
                );
                setSelectedId(tm.id);
                return [...prev, tm];
              }, false);
            }}
            onDuplicate={(id) => {
              updateTimers((prev) => {
                const src = prev.find((x) => x.id === id);
                if (!src) return prev;
                const copy = createTimer(
                  {
                    label: src.label
                      ? `${src.label} ${t("focus.copySuffix")}`
                      : t("focus.timerN", { n: prev.length + 1 }),
                    isPrimary: false,
                    notePath: src.notePath,
                    linkedLineIndex: src.linkedLineIndex,
                    kind: src.kind,
                    workMs: src.workMs,
                    breakMs: src.breakMs,
                    targetMs: src.targetMs,
                  },
                  defaultsRef.current,
                );
                setSelectedId(copy.id);
                return [...prev, copy];
              }, false);
            }}
            onDelete={(id) => {
              updateTimers((prev) => {
                if (prev.length <= 1) return prev;
                const next = prev.filter((x) => x.id !== id);
                if (selectedId === id) setSelectedId(next[0]?.id ?? null);
                return next;
              });
            }}
            onSetPrimary={(id) => {
              updateTimers((prev) => setPrimary(prev, id));
            }}
          />

          <TimerStage
            timer={selected}
            onPatch={(patch) => patchTimer(selected.id, patch)}
            onKind={(kind: FocusTimerKind) => {
              mapSelected((tm) => withKind(tm, kind));
            }}
            onStart={onStart}
            onPause={onPause}
            onResume={onResume}
            onReset={onReset}
            onLap={() => mapSelected((tm) => pushLap(tm, Date.now()), false)}
            onClearLaps={() => mapSelected((tm) => clearLaps(tm), false)}
            onSkip={onSkip}
            onAdjust={(delta) =>
              mapSelected((tm) => adjustTargetMs(tm, delta), false)
            }
            onApplyPreset={onApplyPreset}
            onSaveDefaults={() => void onSaveDefaults()}
          />
        </div>

        {status && (
          <div className="tmn-ok tmn-mt-4">
            {status}
          </div>
        )}

        <AlarmsSection onStatus={setStatus} />

        <p className="tmn-help muted tmn-mt-xl">
          {t(phone ? "focus.timersHintPhone" : "focus.trayTimersHint", {
            marker: t("editor.focusMarker"),
          })}
        </p>
      </div>
    </div>
  );
}
