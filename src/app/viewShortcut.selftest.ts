/**
 * Run: npx vite-node src/app/viewShortcut.selftest.ts
 * View shortcuts (#70): ⌘, Settings; ⌘1–⌘6 main views. Tab keys for Settings.
 */
import { viewShortcut, type ViewKeyEvent } from "./viewShortcut";
import { tabKeyIndex } from "../ui/tabKeys";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const ev = (o: Partial<ViewKeyEvent>): ViewKeyEvent => ({
  key: "",
  code: "",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...o,
});
assert(viewShortcut(ev({ key: ",", metaKey: true })) === "settings", "⌘,");
assert(viewShortcut(ev({ key: ",", ctrlKey: true })) === "settings", "Ctrl+,");
assert(viewShortcut(ev({ code: "Digit1", metaKey: true })) === "note", "⌘1 note");
assert(viewShortcut(ev({ code: "Digit2", ctrlKey: true })) === "calendar", "Ctrl+2 calendar");
assert(viewShortcut(ev({ code: "Digit6", metaKey: true })) === "insight", "⌘6 insight");
assert(viewShortcut(ev({ code: "Digit7", metaKey: true })) === null, "⌘7 unbound");
assert(viewShortcut(ev({ code: "Digit1", metaKey: true, ctrlKey: true })) === null, "⌘⌃1 is a Perspective slot");
assert(viewShortcut(ev({ code: "Digit1", ctrlKey: true, altKey: true })) === null, "Ctrl+Alt+1 is a Perspective slot");
assert(viewShortcut(ev({ code: "Digit1", metaKey: true, shiftKey: true })) === null, "shift excluded");
assert(viewShortcut(ev({ code: "Digit1" })) === null, "needs modifier");

assert(tabKeyIndex(4, 0, "ArrowRight", false) === 1 && tabKeyIndex(4, 3, "ArrowRight", false) === 0, "right wraps");
assert(tabKeyIndex(4, 0, "ArrowLeft", false) === 3, "left wraps");
assert(tabKeyIndex(4, 0, "ArrowLeft", true) === 1, "rtl mirrored");
assert(tabKeyIndex(4, 2, "Home", false) === 0 && tabKeyIndex(4, 0, "End", false) === 3, "home/end");
assert(tabKeyIndex(4, 1, "x", false) === null, "other keys");
console.log("viewShortcut.selftest: ok");
