import { clampDurationMs } from "./format";
import {
  DEFAULT_FOCUS,
  type FocusDefaults,
  type FocusLap,
  type FocusPhase,
  type FocusTimer,
  type FocusTimerKind,
} from "./types";

let seq = 0;

export function newTimerId(): string {
  seq += 1;
  return `timer-${Date.now()}-${seq}`;
}

export function createTimer(
  partial?: Partial<FocusTimer> & { kind?: FocusTimerKind },
  defaults: FocusDefaults = DEFAULT_FOCUS,
): FocusTimer {
  const kind = partial?.kind ?? "pomodoro";
  const workMs = clampDurationMs(partial?.workMs ?? defaults.workMs);
  const breakMs = clampDurationMs(partial?.breakMs ?? defaults.breakMs);
  const targetMs = clampDurationMs(partial?.targetMs ?? defaults.countdownMs);
  const displayMs =
    kind === "stopwatch" ? 0 : kind === "countdown" ? targetMs : workMs;
  return {
    id: partial?.id ?? newTimerId(),
    label: partial?.label ?? "",
    kind,
    workMs,
    breakMs,
    targetMs,
    phase: "idle",
    running: false,
    displayMs,
    endAtMs: null,
    elapsedMs: 0,
    notePath: partial?.notePath ?? null,
    linkedLineIndex:
      partial?.linkedLineIndex === undefined
        ? null
        : partial.linkedLineIndex,
    laps: [],
    cycleCount: 0,
    isPrimary: partial?.isPrimary ?? false,
  };
}

export function phaseDurationMs(timer: FocusTimer, phase: FocusPhase): number {
  if (phase === "break") return timer.breakMs;
  if (timer.kind === "countdown") return timer.targetMs;
  return timer.workMs;
}

export function idleDisplayMs(timer: FocusTimer): number {
  if (timer.kind === "stopwatch") return 0;
  if (timer.kind === "countdown") return timer.targetMs;
  return timer.workMs;
}

export function progressRatio(timer: FocusTimer): number | null {
  if (timer.kind === "stopwatch") return null;
  const total =
    timer.phase === "break"
      ? timer.breakMs
      : timer.kind === "countdown"
        ? timer.targetMs
        : timer.workMs;
  if (total <= 0) return 0;
  if (timer.phase === "idle" && !timer.running) return 0;
  return Math.min(1, Math.max(0, 1 - timer.displayMs / total));
}

/** Stopwatch: endAtMs holds startedAt while running; elapsedMs is accumulated base. */
export function tickStopwatch(timer: FocusTimer, now: number): FocusTimer {
  if (!timer.running || timer.kind !== "stopwatch" || timer.endAtMs == null) {
    return timer;
  }
  return {
    ...timer,
    displayMs: timer.elapsedMs + (now - timer.endAtMs),
  };
}

export function tickTimed(
  timer: FocusTimer,
  now: number,
): { timer: FocusTimer; completed: boolean } {
  if (!timer.running || timer.kind === "stopwatch" || timer.endAtMs == null) {
    return { timer, completed: false };
  }
  const left = timer.endAtMs - now;
  if (left <= 0) {
    return {
      timer: { ...timer, displayMs: 0, running: false, endAtMs: null },
      completed: true,
    };
  }
  return { timer: { ...timer, displayMs: left }, completed: false };
}

export function startTimedPhase(
  timer: FocusTimer,
  phase: Exclude<FocusPhase, "idle">,
  now: number,
): FocusTimer {
  const duration = phaseDurationMs(timer, phase);
  return {
    ...timer,
    phase,
    running: true,
    displayMs: duration,
    endAtMs: now + duration,
  };
}

export function startStopwatch(timer: FocusTimer, now: number): FocusTimer {
  return {
    ...timer,
    kind: "stopwatch",
    phase: "work",
    running: true,
    endAtMs: now,
  };
}

export function pauseTimer(timer: FocusTimer, now: number): FocusTimer {
  if (!timer.running) return timer;
  if (timer.kind === "stopwatch") {
    const startedAt = timer.endAtMs ?? now;
    const elapsedMs = timer.elapsedMs + (now - startedAt);
    return {
      ...timer,
      running: false,
      endAtMs: null,
      elapsedMs,
      displayMs: elapsedMs,
    };
  }
  const left =
    timer.endAtMs != null
      ? Math.max(0, timer.endAtMs - now)
      : timer.displayMs;
  return {
    ...timer,
    running: false,
    endAtMs: null,
    displayMs: left,
  };
}

export function resumeTimer(timer: FocusTimer, now: number): FocusTimer {
  if (timer.kind === "stopwatch") {
    return {
      ...timer,
      running: true,
      endAtMs: now,
      phase: "work",
    };
  }
  const left = Math.max(0, timer.displayMs);
  return {
    ...timer,
    running: true,
    endAtMs: now + left,
    phase: timer.phase === "idle" ? "work" : timer.phase,
  };
}

export function resetTimer(timer: FocusTimer): FocusTimer {
  return {
    ...timer,
    phase: "idle",
    running: false,
    endAtMs: null,
    elapsedMs: 0,
    displayMs: idleDisplayMs(timer),
    laps: [],
  };
}

export function pushLap(timer: FocusTimer, now: number): FocusTimer {
  if (timer.kind !== "stopwatch") return timer;
  const totalMs = timer.running
    ? timer.elapsedMs + (now - (timer.endAtMs ?? now))
    : timer.elapsedMs || timer.displayMs;
  const lastTotal = timer.laps.length
    ? timer.laps[timer.laps.length - 1].totalMs
    : 0;
  const lap: FocusLap = {
    atMs: now,
    splitMs: Math.max(0, totalMs - lastTotal),
    totalMs,
  };
  return {
    ...timer,
    displayMs: totalMs,
    laps: [...timer.laps, lap],
  };
}

export function clearLaps(timer: FocusTimer): FocusTimer {
  return { ...timer, laps: [] };
}

export function setPrimary(timers: FocusTimer[], id: string): FocusTimer[] {
  return timers.map((t) => ({ ...t, isPrimary: t.id === id }));
}

export function ensurePrimary(timers: FocusTimer[]): FocusTimer[] {
  if (timers.length === 0) return timers;
  if (timers.some((t) => t.isPrimary)) return timers;
  return timers.map((t, i) => ({ ...t, isPrimary: i === 0 }));
}

export function withKind(timer: FocusTimer, kind: FocusTimerKind): FocusTimer {
  return resetTimer({ ...timer, kind });
}

export function adjustTargetMs(timer: FocusTimer, deltaMs: number): FocusTimer {
  if (timer.running) return timer;
  if (timer.kind === "countdown") {
    const targetMs = clampDurationMs(timer.targetMs + deltaMs);
    return { ...resetTimer({ ...timer, targetMs }), targetMs, displayMs: targetMs };
  }
  if (timer.kind === "pomodoro") {
    const workMs = clampDurationMs(timer.workMs + deltaMs);
    return { ...resetTimer({ ...timer, workMs }), workMs, displayMs: workMs };
  }
  return timer;
}

export function applyDuration(
  timer: FocusTimer,
  patch: { workMs?: number; breakMs?: number; targetMs?: number },
): FocusTimer {
  if (timer.running) return timer;
  const next: FocusTimer = {
    ...timer,
    workMs: patch.workMs != null ? clampDurationMs(patch.workMs) : timer.workMs,
    breakMs:
      patch.breakMs != null ? clampDurationMs(patch.breakMs) : timer.breakMs,
    targetMs:
      patch.targetMs != null ? clampDurationMs(patch.targetMs) : timer.targetMs,
  };
  const reset = resetTimer(next);
  return {
    ...reset,
    workMs: next.workMs,
    breakMs: next.breakMs,
    targetMs: next.targetMs,
    displayMs: idleDisplayMs(next),
  };
}
