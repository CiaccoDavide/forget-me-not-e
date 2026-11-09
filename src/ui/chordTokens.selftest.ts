/**
 * Run: npx vite-node src/ui/chordTokens.selftest.ts
 * Shortcut chords rendered for the user's platform (#61).
 */
import { chordTokens } from "./chordTokens";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const eq = (a: string[], b: string[]) => a.join("|") === b.join("|");

assert(eq(chordTokens("⌘⇧K", "macos"), ["⌘", "⇧", "K"]), "mac keeps symbols");
assert(eq(chordTokens("⌘⇧K", "windows"), ["Ctrl", "Shift", "K"]), "windows words");
assert(eq(chordTokens("⌘⌥Z", "linux"), ["Ctrl", "Alt", "Z"]), "option → Alt");
assert(eq(chordTokens("⌘↵", "windows"), ["Ctrl", "Enter"]), "return → Enter");
assert(eq(chordTokens("⌘⌃1–9", "windows"), ["Ctrl", "Alt", "1–9"]), "slot chord is Ctrl+Alt on Windows");
assert(eq(chordTokens("⌘⌃1–9", "macos"), ["⌘", "⌃", "1–9"]), "slot chord on mac");
assert(eq(chordTokens("Esc", "windows"), ["Esc"]), "named key");
assert(eq(chordTokens("⌘[", "linux"), ["Ctrl", "["]), "brackets");
console.log("chordTokens.selftest: ok");
