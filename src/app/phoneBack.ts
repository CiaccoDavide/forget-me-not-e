/**
 * Android hardware / gesture back (#139).
 *
 * Pure stack resolution + a listener that takes over Tauri's
 * `onBackButtonPress` (2.9+) so an SPA does not exit until the nav stack is empty.
 */
export type PhoneBackState = {
  /** Search, command, quick open, shortcuts, space menu, etc. */
  overlayOpen: boolean;
  /** Notes mode showing an open note (vs the list). */
  phoneNoteOpen: boolean;
  /** True when mainMode === "note". */
  mainModeIsNote: boolean;
};

export type PhoneBackAction =
  | "close-overlay"
  | "note-to-list"
  | "mode-to-notes"
  | "exit";

/** Highest-priority step for one back press. */
export function resolvePhoneBack(state: PhoneBackState): PhoneBackAction {
  if (state.overlayOpen) return "close-overlay";
  if (!state.mainModeIsNote) return "mode-to-notes";
  if (state.phoneNoteOpen) return "note-to-list";
  return "exit";
}

type BackHandler = () => void | Promise<void>;

let handler: BackHandler | null = null;

/** Register the active phone-back handler; returns unregister. */
export function registerPhoneBackHandler(fn: BackHandler): () => void {
  handler = fn;
  return () => {
    if (handler === fn) handler = null;
  };
}

/** Start listening (no-op / never fires off Android). */
export async function startPhoneBackListener(): Promise<() => void> {
  try {
    const { onBackButtonPress, exit } = await import("@tauri-apps/api/app");
    const listener = await onBackButtonPress(() => {
      const run = handler;
      if (run) {
        void Promise.resolve(run());
        return;
      }
      void exit(0);
    });
    return () => {
      void listener.unregister();
    };
  } catch {
    return () => {};
  }
}
