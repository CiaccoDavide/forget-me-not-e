/**
 * Mobile format bar mic gesture (#147): hold to talk (release transcribes),
 * or a quick tap to start and another tap to stop.
 */

/** Releases sooner than this count as a tap (toggle mode). */
export const PTT_TAP_MS = 300;

export type PttState = {
  /** idle · hold (finger down, recording) · toggle (tapped, recording) */
  mode: "idle" | "hold" | "toggle";
  pressedAt: number;
};

export type PttResult = { state: PttState; action: "start" | "stop" | "none" };

export const initialPtt: PttState = { mode: "idle", pressedAt: 0 };

const idle = (): PttState => ({ mode: "idle", pressedAt: 0 });

export function pttPress(
  state: PttState,
  now: number,
  opts: { busy?: boolean; recording?: boolean } = {},
): PttResult {
  // Recording ended elsewhere (error, cancel): forget a stale toggle.
  const current = opts.recording === false && state.mode !== "idle" ? idle() : state;
  if (current.mode === "toggle") return { state: idle(), action: "stop" };
  if (current.mode === "hold") return { state: current, action: "none" };
  if (opts.busy) return { state: current, action: "none" };
  return { state: { mode: "hold", pressedAt: now }, action: "start" };
}

export function pttRelease(state: PttState, now: number): PttResult {
  if (state.mode !== "hold") return { state, action: "none" };
  if (now - state.pressedAt < PTT_TAP_MS) {
    return { state: { ...state, mode: "toggle" }, action: "none" };
  }
  return { state: idle(), action: "stop" };
}

/** The touch was cancelled (finger slid away, system gesture). */
export function pttCancel(state: PttState): PttResult {
  if (state.mode === "hold") return { state: idle(), action: "stop" };
  return { state, action: "none" };
}
