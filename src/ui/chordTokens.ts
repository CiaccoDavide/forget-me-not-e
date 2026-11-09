/**
 * Keycap tokens for a chord written with Mac symbols (the canonical form in
 * `src/app/shortcuts.ts`), rendered for the user's platform (#61).
 */
const NAMED = new Set(["Esc"]);
const OTHER_OS: Record<string, string> = {
  "⌘": "Ctrl",
  "⌥": "Alt",
  "⇧": "Shift",
  "⌃": "Ctrl",
  "↵": "Enter",
};

export function chordTokens(keys: string, platform: string): string[] {
  if (NAMED.has(keys)) return [keys];
  // Split modifiers off the front; the rest (e.g. "1–9") is one key.
  const chars = Array.from(keys);
  let i = 0;
  while (i < chars.length && "⌘⌥⇧⌃".includes(chars[i])) i += 1;
  const mods = chars.slice(0, i);
  const rest = chars.slice(i).join("");
  const keyTokens = rest === "↵" ? ["↵"] : rest ? [rest] : [];
  if (platform === "macos") return [...mods, ...keyTokens];
  // ⌘⌃digit (Perspective slot) is Ctrl+Alt+digit on Windows/Linux.
  const mapped = mods.join("") === "⌘⌃" ? ["Ctrl", "Alt"] : mods.map((m) => OTHER_OS[m] ?? m);
  return [...new Set(mapped), ...keyTokens.map((k) => OTHER_OS[k] ?? k)];
}
