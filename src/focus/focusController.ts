import type { FocusTimerKind } from "./types";

export type FocusControlApi = {
  startCountdown: (ms: number, notePath?: string | null) => void;
  startPomodoro: (workMs?: number, breakMs?: number) => void;
  startStopwatch: () => void;
  pausePrimary: () => void;
  resumePrimary: () => void;
  resetPrimary: () => void;
  addTimer: (
    kind: FocusTimerKind,
    opts?: { targetMs?: number; workMs?: number; breakMs?: number },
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
