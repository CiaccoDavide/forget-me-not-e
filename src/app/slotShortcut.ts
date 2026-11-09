/** The parts of a KeyboardEvent the slot shortcut looks at. */
export type SlotKeyEvent = Pick<
  KeyboardEvent,
  "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "getModifierState"
>;

/**
 * Perspective slot (1–9) for ⌘⌃digit (macOS) or Ctrl+Alt+digit (Windows /
 * Linux), else null. AltGr is reported as Ctrl+Alt on Windows and is used to
 * type `{ [ ] } \ | ~`, so it never counts as the shortcut (#57).
 */
export function perspectiveSlotFromKey(e: SlotKeyEvent): number | null {
  const digit = e.code.match(/^Digit([1-9])$/);
  if (!digit || e.shiftKey) return null;
  const macSlot = e.metaKey && e.ctrlKey && !e.altKey;
  const winSlot = e.ctrlKey && e.altKey && !e.metaKey && !e.getModifierState("AltGraph");
  return macSlot || winSlot ? Number(digit[1]) : null;
}
