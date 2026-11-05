import { sendNotification } from "@tauri-apps/plugin-notification";
import { useCallback, useEffect, useRef, useState } from "react";
import { getAppConfig, setFocusPrefs } from "../app/config";
import {
  ensureNotificationPermission,
  isQuietHours,
} from "../tasks/notifications";

type Mode = "pomodoro" | "countdown" | "stopwatch";
type Phase = "work" | "break" | "idle";

type Props = {
  onClose: () => void;
};

function formatMs(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function FocusPanel({ onClose }: Props) {
  const [mode, setMode] = useState<Mode>("pomodoro");
  const [phase, setPhase] = useState<Phase>("idle");
  const [running, setRunning] = useState(false);
  const [displayMs, setDisplayMs] = useState(25 * 60 * 1000);
  const [workMin, setWorkMin] = useState(25);
  const [breakMin, setBreakMin] = useState(5);
  const [countdownMin, setCountdownMin] = useState(10);
  const [status, setStatus] = useState<string | null>(null);

  const endAtRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const tickRef = useRef<number | null>(null);
  const phaseRef = useRef<Phase>("idle");
  const modeRef = useRef<Mode>("pomodoro");
  phaseRef.current = phase;
  modeRef.current = mode;

  useEffect(() => {
    void getAppConfig()
      .then((c) => {
        setWorkMin(c.focusWorkMinutes);
        setBreakMin(c.focusBreakMinutes);
        setCountdownMin(c.focusCountdownMinutes);
        setDisplayMs(c.focusWorkMinutes * 60 * 1000);
      })
      .catch(() => {});
  }, []);

  const clearTick = () => {
    if (tickRef.current != null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
  };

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

  const startPhase = useCallback(
    (next: Phase, minutes: number) => {
      clearTick();
      setPhase(next);
      phaseRef.current = next;
      const ms = minutes * 60 * 1000;
      setDisplayMs(ms);
      endAtRef.current = Date.now() + ms;
      setRunning(true);
      tickRef.current = window.setInterval(() => {
        const end = endAtRef.current;
        if (end == null) return;
        const left = end - Date.now();
        if (left <= 0) {
          clearTick();
          setDisplayMs(0);
          setRunning(false);
          endAtRef.current = null;
          const m = modeRef.current;
          const p = phaseRef.current;
          if (m === "pomodoro") {
            if (p === "work") {
              void notifyComplete("Pomodoro complete", "Time for a break.");
              startPhase("break", breakMin);
            } else if (p === "break") {
              void notifyComplete("Break over", "Ready for another focus block?");
              setPhase("idle");
              phaseRef.current = "idle";
              setDisplayMs(workMin * 60 * 1000);
            }
          } else if (m === "countdown") {
            void notifyComplete("Countdown finished", "Timer reached zero.");
            setPhase("idle");
            phaseRef.current = "idle";
            setDisplayMs(countdownMin * 60 * 1000);
          }
        } else {
          setDisplayMs(left);
        }
      }, 200);
    },
    [breakMin, countdownMin, notifyComplete, workMin],
  );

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

  useEffect(() => () => clearTick(), []);

  const resetDisplayForMode = (next: Mode) => {
    clearTick();
    setRunning(false);
    setPhase("idle");
    phaseRef.current = "idle";
    endAtRef.current = null;
    elapsedRef.current = 0;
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
          void notifyComplete("Pomodoro complete", "Time for a break.");
          startPhase("break", breakMin);
        } else if (modeRef.current === "pomodoro" && phaseRef.current === "break") {
          void notifyComplete("Break over", "Ready for another focus block?");
          setPhase("idle");
          setDisplayMs(workMin * 60 * 1000);
        } else {
          void notifyComplete("Countdown finished", "Timer reached zero.");
          setPhase("idle");
          setDisplayMs(countdownMin * 60 * 1000);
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
        </div>
        <div className="editor-toolbar-right">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Back to notes
          </button>
        </div>
      </div>

      <div className="focus-body">
        <div className="focus-modes" role="tablist" aria-label="Timer mode">
          {(
            [
              ["pomodoro", "Pomodoro"],
              ["countdown", "Countdown"],
              ["stopwatch", "Stopwatch"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              className={`btn ${mode === id ? "btn-primary" : ""}`}
              disabled={running}
              onClick={() => {
                setMode(id);
                modeRef.current = id;
                resetDisplayForMode(id);
              }}
            >
              {label}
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

        <div className="focus-prefs">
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
        </div>
        <button
          type="button"
          className="btn"
          style={{ marginTop: "0.65rem" }}
          disabled={running}
          onClick={() => void savePrefs()}
        >
          Save defaults
        </button>

        {status && (
          <div className="sync-ok" style={{ marginTop: "0.75rem" }}>
            {status}
          </div>
        )}
        <p className="sync-help muted" style={{ marginTop: "1rem" }}>
          Timers run while the app is open or in the tray. They do not survive a
          full Quit yet.
        </p>
      </div>
    </div>
  );
}
