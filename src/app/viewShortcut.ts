export type ViewKeyEvent = Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">;
export type ViewShortcutTarget = "settings" | "note" | "calendar" | "focus" | "library" | "brief" | "insight";

const DIGIT_VIEWS: Record<string, ViewShortcutTarget> = {
  Digit1: "note",
  Digit2: "calendar",
  Digit3: "focus",
  Digit4: "library",
  Digit5: "brief",
  Digit6: "insight",
};

/**
 * ⌘, (Ctrl+, elsewhere) → Settings; ⌘1–⌘6 → main views (#70). Exactly one
 * of ⌘/Ctrl and no Alt/Shift, so ⌘⌃digit / Ctrl+Alt+digit stay Perspective slots.
 */
export function viewShortcut(e: ViewKeyEvent): ViewShortcutTarget | null {
  if (e.metaKey === e.ctrlKey || e.altKey || e.shiftKey) return null;
  if (e.key === ",") return "settings";
  return DIGIT_VIEWS[e.code] ?? null;
}
