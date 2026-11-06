export type FocusTimerKind = "pomodoro" | "countdown" | "stopwatch";
export type FocusPhase = "idle" | "work" | "break";

export type FocusLap = {
  atMs: number;
  splitMs: number;
  totalMs: number;
};

export type FocusTimer = {
  id: string;
  label: string;
  kind: FocusTimerKind;
  /** Pomodoro work length. */
  workMs: number;
  /** Pomodoro break length. */
  breakMs: number;
  /** Countdown target length. */
  targetMs: number;
  phase: FocusPhase;
  running: boolean;
  /** Shown clock: remaining (down) or elapsed (up). */
  displayMs: number;
  /** Wall-clock end while a timed phase is running. */
  endAtMs: number | null;
  /** Stopwatch elapsed when paused / base for resume. */
  elapsedMs: number;
  notePath: string | null;
  laps: FocusLap[];
  /** Completed pomodoro work cycles in this instance. */
  cycleCount: number;
  isPrimary: boolean;
};

export type FocusLaunch = {
  /** Legacy minute launch (converted to ms). */
  initialMinutes?: number;
  /** Preferred: exact duration in ms. */
  initialMs?: number;
  linkedNotePath?: string | null;
  autoStartCountdown?: boolean;
};

export type FocusDefaults = {
  workMs: number;
  breakMs: number;
  countdownMs: number;
};

export const DEFAULT_FOCUS: FocusDefaults = {
  workMs: 25 * 60_000,
  breakMs: 5 * 60_000,
  countdownMs: 10 * 60_000,
};

export const FOCUS_PRESETS = [
  { id: "5", labelKey: "focus.preset5", targetMs: 5 * 60_000 },
  { id: "15", labelKey: "focus.preset15", targetMs: 15 * 60_000 },
  { id: "25", labelKey: "focus.preset25", targetMs: 25 * 60_000 },
  { id: "45", labelKey: "focus.preset45", targetMs: 45 * 60_000 },
  {
    id: "50-10",
    labelKey: "focus.preset5010",
    workMs: 50 * 60_000,
    breakMs: 10 * 60_000,
  },
] as const;
