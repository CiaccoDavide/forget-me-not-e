import type { FocusTimerKind } from "./types";

export type FocusControlApi = {
  startCountdown: (
    ms: number,
    notePath?: string | null,
    lineIndex?: number | null,
  ) => void;
  startPomodoro: (workMs?: number, breakMs?: number) => void;
  startStopwatch: () => void;
  pausePrimary: () => void;
  resumePrimary: () => void;
  resetPrimary: () => void;
  /** Pause by label (case-insensitive); empty/missing → primary. */
  pauseByLabel: (label?: string | null) => void;
  resumeByLabel: (label?: string | null) => void;
  resetByLabel: (label?: string | null) => void;
  addTimer: (
    kind: FocusTimerKind,
    opts?: {
      targetMs?: number;
      workMs?: number;
      breakMs?: number;
      label?: string | null;
    },
  ) => void;
};

let api: FocusControlApi | null = null;

export function registerFocusControl(next: FocusControlApi): () => void {
  api = next;
  return () => {
    if (api === next) api = null;
  };
}

export function getFocusControl(): FocusControlApi | null {
  return api;
}
