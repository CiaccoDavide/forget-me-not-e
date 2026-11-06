export type ShortcutEntry = {
  keys: string;
  action: string;
};

/** Display strings use ⌘; Windows/Linux users map Meta→Ctrl in the help copy. */
export const APP_SHORTCUTS: ShortcutEntry[] = [
  { keys: "⌘N", action: "New note" },
  { keys: "⌘⇧N", action: "Quick capture (clipboard → Capture/ note; tray menu too)" },
  { keys: "⌘⇧D", action: "Open today’s daily note (Daily/YYYY-MM-DD.md)" },
  { keys: "⌘⇧W", action: "Open this week’s note (Weekly/YYYY-Www.md)" },
  {
    keys: "Mic",
    action:
      "Audio note (Insert → Audio note… / Library → Record): local capture + live on-device transcript (~3s)",
  },
  {
    keys: "Mic",
    action:
      "Dictate (on-device): live transcript in strip, insert on Stop — local Whisper (~142 MB model first use; language in Settings)",
  },
  {
    keys: "OS",
    action:
      "System dictation (Insert → System dictation…): macOS Fn×2 / Windows Win+H / Linux desktop IME (follows OS language)",
  },

  { keys: "⌘S", action: "Save note" },
  { keys: "⌘F", action: "Find/replace in note (in editor) / sidebar filter (elsewhere)" },
  { keys: "⌘G", action: "Find next (in editor)" },
  { keys: "⌘⇧G", action: "Find previous (in editor)" },
  { keys: "⌘⌥G", action: "Go to line (in editor)" },
  { keys: "⌘P", action: "Quick open note" },
  { keys: "⌘⇧F", action: "Search notes/tasks/events (#tag is:task is:event due:…)" },
  { keys: "⌘⇧T", action: "Task inbox (all open tasks)" },
  { keys: "⌘K", action: "Shortcuts help (outside editor)" },
  { keys: "⌘B", action: "Bold (in editor)" },
  { keys: "⌘I", action: "Italic (in editor)" },
  { keys: "⌘K", action: "Insert link (in editor)" },
  { keys: "⌘⇧8", action: "Bullet list (in editor)" },
  {
    keys: "Due",
    action:
      "Format → Due / time / Repeat: @due(YYYY-MM-DD[ HH:MM] every:day|week|month); complete advances repeat",
  },
  {
    keys: "ICS",
    action: "Calendar → Export ICS… / Import ICS… (vault @due + @event; import → Calendar/Imported-*.md)",
  },
  { keys: "⌘↵", action: "Toggle checklist on current line" },
  { keys: "Esc", action: "Close palette / help / find panel" },
];

export function modKey(e: KeyboardEvent): boolean {
  return e.metaKey || e.ctrlKey;
}
