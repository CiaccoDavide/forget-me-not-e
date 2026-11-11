/**
 * Single source for keyboard chords shown in the cheatsheet and command palette (#117).
 * Mac symbols; `chordTokens` remaps for other platforms.
 */
export const SHORTCUT_CHORDS = {
  newNote: "⌘N",
  quickCapture: "⌘⇧N",
  dailyNote: "⌘⇧D",
  weeklyNote: "⌘⇧W",
  saveNote: "⌘S",
  find: "⌘F",
  quickOpen: "⌘P",
  commandPalette: "⌘⇧P",
  openSettings: "⌘,",
  toggleSidebar: "⌘\\",
  navBack: "⌘[",
  navForward: "⌘]",
  search: "⌘⇧F",
  taskInbox: "⌘⇧T",
  voiceCommand: "⌘⇧K",
  assist: "⌘⇧A",
  readableMode: "⌘⇧R",
  readAloud: "⌘⌥R",
  zenMode: "⌘⌥Z",
  shortcutsHelp: "⌘K",
  appUndo: "⌘Z",
} as const;

export type ShortcutChordId = keyof typeof SHORTCUT_CHORDS;
