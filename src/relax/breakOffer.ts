/** Focus → Relax tie-in (#129): a pomodoro break announces itself here. */

export const FOCUS_BREAK_EVENT = "fmn:focus-break";

export type FocusBreakDetail = { endsAtMs: number };

export function announceFocusBreak(endsAtMs: number): void {
  if (!Number.isFinite(endsAtMs)) return;
  window.dispatchEvent(
    new CustomEvent<FocusBreakDetail>(FOCUS_BREAK_EVENT, {
      detail: { endsAtMs },
    }),
  );
}

let acceptedBreakEndsAt: number | null = null;

/** Set when the user opens Relax from a break offer; Relax shows "Break over". */
export function setAcceptedBreak(endsAtMs: number | null): void {
  acceptedBreakEndsAt = endsAtMs;
}

export function getAcceptedBreak(): number | null {
  return acceptedBreakEndsAt;
}
