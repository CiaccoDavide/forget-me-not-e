import { sendNotification } from "@tauri-apps/plugin-notification";
import {
  ArrowLeft,
  Hourglass,
  Timer,
  Trash2,
  Watch,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteAlarm,
  listAlarms,
  upsertAlarm,
  type Alarm,
} from "../alarms/api";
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
  isQuietHours,
} from "../tasks/notifications";
import { IconBtn } from "../ui/IconBtn";

type Mode = "pomodoro" | "countdown" | "stopwatch";
type Phase = "work" | "break" | "idle";

export type FocusLaunch = {
  initialMinutes?: number;
  linkedNotePath?: string | null;
  autoStartCountdown?: boolean;
};

type Props = {
  onClose: () => void;
} & FocusLaunch;

function formatMs(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function FocusPanel({
  onClose,
  initialMinutes,
  linkedNotePath = null,
  autoStartCountdown = false,
}: Props) {
  const [mode, setMode] = useState<Mode>(
    initialMinutes != null ? "countdown" : "pomodoro",
  );
  const [phase, setPhase] = useState<Phase>("idle");
  const [running, setRunning] = useState(false);
  const [displayMs, setDisplayMs] = useState(
    (initialMinutes ?? 25) * 60 * 1000,
  );
  const [workMin, setWorkMin] = useState(25);
  const [breakMin, setBreakMin] = useState(5);
  const [countdownMin, setCountdownMin] = useState(initialMinutes ?? 10);
  const [status, setStatus] = useState<string | null>(null);
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [alarmDate, setAlarmDate] = useState("");
  const [alarmTime, setAlarmTime] = useState("09:00");
  const [alarmLabel, setAlarmLabel] = useState("");

  const endAtRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const tickRef = useRef<number | null>(null);
  const phaseRef = useRef<Phase>("idle");
  const modeRef = useRef<Mode>(initialMinutes != null ? "countdown" : "pomodoro");
  const linkedRef = useRef(linkedNotePath);
  linkedRef.current = linkedNotePath;
  const sessionLogRef = useRef(true);
  const workMinRef = useRef(workMin);
  const breakMinRef = useRef(breakMin);
  const countdownMinRef = useRef(countdownMin);
  workMinRef.current = workMin;
  breakMinRef.current = breakMin;
  countdownMinRef.current = countdownMin;
  phaseRef.current = phase;
  modeRef.current = mode;

  const autoStartedRef = useRef(false);

  const refreshAlarms = useCallback(() => {
    void listAlarms()
      .then(setAlarms)
      .catch(() => setAlarms([]));
  }, []);

  useEffect(() => {
    void getAppConfig()
      .then((c) => {
        setWorkMin(c.focusWorkMinutes);
        setBreakMin(c.focusBreakMinutes);
        sessionLogRef.current = c.focusSessionLog;
        if (initialMinutes == null) {
          setCountdownMin(c.focusCountdownMinutes);
          setDisplayMs(c.focusWorkMinutes * 60 * 1000);
        } else {
          setCountdownMin(initialMinutes);
          setDisplayMs(initialMinutes * 60 * 1000);
        }
      })
      .catch(() => {});
    refreshAlarms();
  }, [initialMinutes, refreshAlarms]);

  const clearTick = () => {
    if (tickRef.current != null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
  };

  const logSession = useCallback(async (modeName: string, minutes: number) => {
    if (!sessionLogRef.current) return;
    try {
      await appendFocusSession({
        mode: modeName,
        minutes,
        notePath: linkedRef.current,
      });
    } catch {
      /* vault may be closed */
    }
  }, []);

  const notifyComplete = useCallback(async (title: string, body: string) => {
    if (isQuietHours()) {
      setStatus("Phase complete (quiet hours — no notification)");
      return;
    }
    const ok = await ensureNotificationPermission();
    if (!ok) {
      setStatus("Phase complete (notifications blocked)");
      return;
    }
    sendNotification({ title, body });
    setStatus(title);
  }, []);

  const formatTrayLeft = (leftMs: number) => {
    const total = Math.max(0, Math.ceil(leftMs / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const startPhase = useCallback(
    (next: Phase, minutes: number) => {
      clearTick();
      setPhase(next);
      phaseRef.current = next;
      const ms = minutes * 60 * 1000;
      setDisplayMs(ms);
      const endAt = Date.now() + ms;
      endAtRef.current = endAt;
      setRunning(true);
      const label =
        next === "break"
          ? "Focus break"
          : modeRef.current === "countdown"
            ? "Countdown"
            : "Focus";
      void setFocusEnd({
        endAtMs: endAt,
        label,
        notePath: linkedRef.current,
      });
      void setTrayTooltip(`${label} ${formatTrayLeft(ms)}`);
      tickRef.current = window.setInterval(() => {
        const end = endAtRef.current;
        if (end == null) return;
        const left = end - Date.now();
        if (left <= 0) {
          clearTick();
          setDisplayMs(0);
          setRunning(false);
          endAtRef.current = null;
          void clearFocusEnd();
          void setTrayTooltip("Forget me not(e)");
          const m = modeRef.current;
          const p = phaseRef.current;
          if (m === "pomodoro") {
            if (p === "work") {
              void logSession("pomodoro", workMinRef.current);
              void notifyComplete("Pomodoro complete", "Time for a break.");
              startPhase("break", breakMinRef.current);
            } else if (p === "break") {
              void notifyComplete("Break over", "Ready for another focus block?");
              setPhase("idle");
              phaseRef.current = "idle";
              setDisplayMs(workMinRef.current * 60 * 1000);
            }
          } else if (m === "countdown") {
            void logSession("countdown", countdownMinRef.current);
            void notifyComplete("Countdown finished", "Timer reached zero.");
            setPhase("idle");
            phaseRef.current = "idle";
            setDisplayMs(countdownMinRef.current * 60 * 1000);
          }
        } else {
          setDisplayMs(left);
          if (Math.floor(left / 1000) % 5 === 0) {
            void setTrayTooltip(
              `${label} ${formatTrayLeft(left)}`,
            );
          }
        }
      }, 200);
    },
    [logSession, notifyComplete],
  );

  useEffect(() => {
    if (!autoStartCountdown || autoStartedRef.current) return;
    if (initialMinutes == null) return;
    autoStartedRef.current = true;
    setMode("countdown");
    modeRef.current = "countdown";
    startPhase("work", initialMinutes);
  }, [autoStartCountdown, initialMinutes, startPhase]);

  // stopwatch tick
  useEffect(() => {
    if (mode !== "stopwatch" || !running) return;
    const started = Date.now() - elapsedRef.current;
    tickRef.current = window.setInterval(() => {
      elapsedRef.current = Date.now() - started;
      setDisplayMs(elapsedRef.current);
    }, 200);
    return () => clearTick();
  }, [mode, running]);

  useEffect(
    () => () => {
      clearTick();
      // Keep focus-end marker so the headless agent can notify after Quit.
      void setTrayTooltip("Forget me not(e)");
    },
    [],
  );

  const resetDisplayForMode = (next: Mode) => {
    clearTick();
    setRunning(false);
    setPhase("idle");
    phaseRef.current = "idle";
    endAtRef.current = null;
    elapsedRef.current = 0;
    void clearFocusEnd();
    void setTrayTooltip("Forget me not(e)");
    if (next === "pomodoro") setDisplayMs(workMin * 60 * 1000);
    else if (next === "countdown") setDisplayMs(countdownMin * 60 * 1000);
    else setDisplayMs(0);
  };

  const onStart = () => {
    setStatus(null);
    if (mode === "stopwatch") {
      setRunning(true);
      setPhase("work");
      return;
    }
    if (mode === "pomodoro") {
      startPhase("work", workMin);
      return;
    }
    startPhase("work", countdownMin);
  };

  const onPause = () => {
    if (mode === "stopwatch") {
      clearTick();
      setRunning(false);
      return;
    }
    if (endAtRef.current != null) {
      const left = Math.max(0, endAtRef.current - Date.now());
      setDisplayMs(left);
      endAtRef.current = null;
    }
    clearTick();
    setRunning(false);
  };

  const onResume = () => {
    if (mode === "stopwatch") {
      setRunning(true);
      return;
    }
    const left = displayMs;
    endAtRef.current = Date.now() + left;
    setRunning(true);
    tickRef.current = window.setInterval(() => {
      const end = endAtRef.current;
      if (end == null) return;
      const rem = end - Date.now();
      if (rem <= 0) {
        clearTick();
        setDisplayMs(0);
        setRunning(false);
        endAtRef.current = null;
        if (modeRef.current === "pomodoro" && phaseRef.current === "work") {
          void logSession("pomodoro", workMinRef.current);
          void notifyComplete("Pomodoro complete", "Time for a break.");
          startPhase("break", breakMinRef.current);
        } else if (
          modeRef.current === "pomodoro" &&
          phaseRef.current === "break"
        ) {
          void notifyComplete("Break over", "Ready for another focus block?");
          setPhase("idle");
          setDisplayMs(workMinRef.current * 60 * 1000);
        } else {
          void logSession("countdown", countdownMinRef.current);
          void notifyComplete("Countdown finished", "Timer reached zero.");
          setPhase("idle");
          setDisplayMs(countdownMinRef.current * 60 * 1000);
        }
      } else {
        setDisplayMs(rem);
      }
    }, 200);
  };

  const onReset = () => resetDisplayForMode(mode);

  const savePrefs = async () => {
    try {
      await setFocusPrefs({
        workMinutes: workMin,
        breakMinutes: breakMin,
        countdownMinutes: countdownMin,
      });
      setStatus("Focus prefs saved");
      if (!running && phase === "idle") {
        if (mode === "pomodoro") setDisplayMs(workMin * 60 * 1000);
        if (mode === "countdown") setDisplayMs(countdownMin * 60 * 1000);
      }
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    }
  };

  const phaseLabel =
    mode === "stopwatch"
      ? running
        ? "Stopwatch running"
        : "Stopwatch"
      : phase === "work"
        ? mode === "pomodoro"
          ? "Focus"
          : "Counting down"
        : phase === "break"
          ? "Break"
          : "Ready";

  return (
    <div className="editor-pane sync-pane focus-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">Focus</div>
          {linkedNotePath && (
            <span className="muted mono" style={{ fontSize: "0.75rem" }}>
              {linkedNotePath}
            </span>
          )}
        </div>
        <div className="editor-toolbar-right">
          <IconBtn
            icon={ArrowLeft}
            title="Back to notes"
            onClick={onClose}
          />
        </div>
      </div>

      <div className="focus-body">
        <div
          className="segmented focus-modes"
          role="tablist"
          aria-label="Timer mode"
        >
          {(
            [
              ["pomodoro", "Pomodoro", Timer],
              ["countdown", "Countdown", Hourglass],
              ["stopwatch", "Stopwatch", Watch],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              className={mode === id ? "active" : ""}
              title={label}
              aria-label={label}
              disabled={running}
              onClick={() => {
                setMode(id);
                modeRef.current = id;
                resetDisplayForMode(id);
              }}
            >
              <Icon size={14} strokeWidth={1.75} aria-hidden />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="focus-display mono" aria-live="polite">
          {formatMs(displayMs)}
        </div>
        <div className="focus-phase">{phaseLabel}</div>

        <div className="focus-controls">
          {!running ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (
                  mode !== "stopwatch" &&
                  phase !== "idle" &&
                  displayMs > 0 &&
                  displayMs <
                    (mode === "pomodoro"
                      ? (phase === "break" ? breakMin : workMin)
                      : countdownMin) *
                      60 *
                      1000
                ) {
                  onResume();
                } else {
                  onStart();
                }
              }}
            >
              {phase !== "idle" && displayMs > 0 ? "Resume" : "Start"}
            </button>
          ) : (
            <button type="button" className="btn" onClick={onPause}>
              Pause
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onReset}>
            Reset
          </button>
        </div>

        {mode !== "stopwatch" && (
          <div className="focus-prefs">
            {mode === "pomodoro" && (
              <>
                <label className="meta-field">
                  <span className="meta-label">Work (min)</span>
                  <input
                    className="field"
                    type="number"
                    min={1}
                    max={180}
                    value={workMin}
                    disabled={running}
                    onChange={(e) => setWorkMin(Number(e.target.value) || 1)}
                  />
                </label>
                <label className="meta-field">
                  <span className="meta-label">Break (min)</span>
                  <input
                    className="field"
                    type="number"
                    min={1}
                    max={60}
                    value={breakMin}
                    disabled={running}
                    onChange={(e) => setBreakMin(Number(e.target.value) || 1)}
                  />
                </label>
              </>
            )}
            {mode === "countdown" && (
              <label className="meta-field">
                <span className="meta-label">Countdown (min)</span>
                <input
                  className="field"
                  type="number"
                  min={1}
                  max={180}
                  value={countdownMin}
                  disabled={running}
                  onChange={(e) => setCountdownMin(Number(e.target.value) || 1)}
                />
              </label>
            )}
          </div>
        )}
        {mode !== "stopwatch" && (
          <button
            type="button"
            className="btn"
            style={{ marginTop: "0.65rem" }}
            disabled={running}
            onClick={() => void savePrefs()}
          >
            Save defaults
          </button>
        )}

        {status && (
          <div className="sync-ok" style={{ marginTop: "0.75rem" }}>
            {status}
          </div>
        )}

        <details className="details-block" style={{ marginTop: "1.25rem" }}>
          <summary>Alarms</summary>
          <div className="details-block-body">
            <p className="sync-help muted" style={{ margin: 0 }}>
              Quiet hours / after-Quit: Settings → Background. Session log:
              Settings → Background.
            </p>
            <div className="sync-row" style={{ gap: "0.45rem" }}>
              <input
                className="field"
                type="date"
                value={alarmDate}
                onChange={(e) => setAlarmDate(e.target.value)}
                aria-label="Alarm date"
              />
              <input
                className="field"
                type="time"
                value={alarmTime}
                onChange={(e) => setAlarmTime(e.target.value)}
                aria-label="Alarm time"
              />
              <input
                className="field"
                placeholder="Label"
                value={alarmLabel}
                onChange={(e) => setAlarmLabel(e.target.value)}
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (!alarmDate || !alarmTime || !alarmLabel.trim()) {
                    setStatus("Alarm needs date, time, and label");
                    return;
                  }
                  const at = `${alarmDate} ${alarmTime}`;
                  void upsertAlarm({ at, label: alarmLabel.trim() })
                    .then(() => {
                      setAlarmLabel("");
                      setStatus("Alarm scheduled");
                      refreshAlarms();
                    })
                    .catch((e) =>
                      setStatus(e instanceof Error ? e.message : String(e)),
                    );
                }}
              >
                Add
              </button>
            </div>
            <ul className="calendar-task-list">
              {alarms.filter((a) => !a.fired).length === 0 ? (
                <li className="muted">No upcoming alarms.</li>
              ) : (
                alarms
                  .filter((a) => !a.fired)
                  .map((a) => (
                    <li
                      key={a.id}
                      className="sync-row"
                      style={{ gap: "0.55rem" }}
                    >
                      <span className="mono muted">{a.at}</span>
                      <span style={{ flex: 1 }}>{a.label}</span>
                      <IconBtn
                        icon={Trash2}
                        title="Delete alarm"
                        danger
                        onClick={() => {
                          void deleteAlarm(a.id)
                            .then(() => refreshAlarms())
                            .catch((e) =>
                              setStatus(
                                e instanceof Error ? e.message : String(e),
                              ),
                            );
                        }}
                      />
                    </li>
                  ))
              )}
            </ul>
          </div>
        </details>

        <p className="sync-help muted" style={{ marginTop: "0.85rem" }}>
          Tray keeps timers alive; full Quit does not. Use Insert → Start 25m or{" "}
          <span className="mono">@focus(25m)</span>.
        </p>
      </div>
    </div>
  );
}
