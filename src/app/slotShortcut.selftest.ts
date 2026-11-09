/**
 * Run: npx vite-node src/app/slotShortcut.selftest.ts
 *
 * Perspective slot shortcut (#57): AltGr on Windows arrives as Ctrl+Alt and
 * must type characters, not switch Perspective.
 */
import { perspectiveSlotFromKey, type SlotKeyEvent } from "./slotShortcut";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const key = (over: Partial<SlotKeyEvent> & { altGraph?: boolean }): SlotKeyEvent => ({
  code: "Digit7",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  getModifierState: (m: string) => m === "AltGraph" && Boolean(over.altGraph),
  ...over,
});

assert(perspectiveSlotFromKey(key({ metaKey: true, ctrlKey: true })) === 7, "mac ⌘⌃7");
assert(perspectiveSlotFromKey(key({ ctrlKey: true, altKey: true })) === 7, "win Ctrl+Alt+7");
assert(
  perspectiveSlotFromKey(key({ ctrlKey: true, altKey: true, altGraph: true })) === null,
  "AltGr+7 ({ on German layouts) is typing, not a shortcut",
);
assert(perspectiveSlotFromKey(key({ code: "Digit0", ctrlKey: true, altKey: true })) === null, "0 is not a slot");
assert(perspectiveSlotFromKey(key({ ctrlKey: true, altKey: true, shiftKey: true })) === null, "shift excluded");
assert(perspectiveSlotFromKey(key({ code: "KeyA", metaKey: true, ctrlKey: true })) === null, "letters ignored");

console.log("slotShortcut.selftest: ok");
