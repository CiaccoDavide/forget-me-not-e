import type { TFunction } from "i18next";
import { SHORTCUT_CHORDS } from "../commands/shortcutChords";

export type ShortcutEntry = {
  /** Chord in Mac symbols; rendered per platform by `chordTokens` (#61). */
  keys: string;
  action: string;
  /** Not a key chord (menu / mic / syntax); listed under "Other ways". */
  gesture?: boolean;
};

/** Help list. Chords are written once with Mac symbols and shown as Ctrl/Alt/Shift elsewhere. */
export function getAppShortcuts(t: TFunction): ShortcutEntry[] {
  return [
    { keys: SHORTCUT_CHORDS.newNote, action: t("shortcuts.newNote") },
    { keys: SHORTCUT_CHORDS.quickCapture, action: t("shortcuts.quickCapture") },
    { keys: SHORTCUT_CHORDS.dailyNote, action: t("shortcuts.dailyNote") },
    { keys: SHORTCUT_CHORDS.weeklyNote, action: t("shortcuts.weeklyNote") },
    { keys: "Mic", action: t("shortcuts.audioNote"), gesture: true },
    { keys: "Mic", action: t("shortcuts.dictate"), gesture: true },
    { keys: "OS", action: t("shortcuts.systemDictation"), gesture: true },
    { keys: SHORTCUT_CHORDS.saveNote, action: t("shortcuts.saveNote") },
    { keys: SHORTCUT_CHORDS.find, action: t("shortcuts.find") },
    { keys: "⌘G", action: t("shortcuts.findNext") },
    { keys: "⌘⇧G", action: t("shortcuts.findPrev") },
    { keys: "⌘⌥G", action: t("shortcuts.goToLine") },
    { keys: SHORTCUT_CHORDS.quickOpen, action: t("shortcuts.quickOpen") },
    {
      keys: SHORTCUT_CHORDS.commandPalette,
      action: t("shortcuts.commandPalette"),
    },
    { keys: SHORTCUT_CHORDS.openSettings, action: t("shortcuts.openSettings") },
    { keys: "⌘1–6", action: t("shortcuts.switchViews") },
    { keys: SHORTCUT_CHORDS.toggleSidebar, action: t("shortcuts.toggleSidebar") },
    { keys: SHORTCUT_CHORDS.navBack, action: t("shortcuts.navBack") },
    { keys: SHORTCUT_CHORDS.navForward, action: t("shortcuts.navForward") },
    { keys: SHORTCUT_CHORDS.search, action: t("shortcuts.search") },
    { keys: SHORTCUT_CHORDS.taskInbox, action: t("shortcuts.taskInbox") },
    { keys: SHORTCUT_CHORDS.voiceCommand, action: t("shortcuts.voiceCommand") },
    { keys: SHORTCUT_CHORDS.assist, action: t("shortcuts.assist") },
    { keys: SHORTCUT_CHORDS.readableMode, action: t("shortcuts.readableMode") },
    { keys: SHORTCUT_CHORDS.readAloud, action: t("shortcuts.readAloud") },
    { keys: SHORTCUT_CHORDS.zenMode, action: t("shortcuts.zenMode") },
    { keys: "⌘L", action: t("shortcuts.holdDictate") },
    { keys: "⌘⇧L", action: t("shortcuts.holdCommand") },
    { keys: SHORTCUT_CHORDS.shortcutsHelp, action: t("shortcuts.shortcutsHelp") },
    { keys: SHORTCUT_CHORDS.appUndo, action: t("shortcuts.appUndo") },
    { keys: "⌘⌃1–9", action: t("shortcuts.spaceSlot") },
    { keys: "⌘B", action: t("shortcuts.bold") },
    { keys: "⌘I", action: t("shortcuts.italic") },
    { keys: "⌘K", action: t("shortcuts.insertLink") },
    { keys: "⌘⇧8", action: t("shortcuts.bulletList") },
    { keys: "Due", action: t("shortcuts.dueRepeat"), gesture: true },
    { keys: "ICS", action: t("shortcuts.ics"), gesture: true },
    { keys: "⌘↵", action: t("shortcuts.toggleChecklist") },
    { keys: "Esc", action: t("shortcuts.closePalette") },
    { keys: "M", action: t("shortcuts.moveNote") },
  ];
}

/** Keyboard-chord tips for the sidebar footer cycler (subset of help list). */
export function getShortcutTips(t: TFunction): ShortcutEntry[] {
  const tips: ShortcutEntry[] = [];
  let sawModK = false;
  for (const row of getAppShortcuts(t)) {
    if (row.gesture) continue;
    if (row.keys === "⌘K") {
      if (sawModK) continue;
      sawModK = true;
    }
    tips.push(row);
  }
  return tips;
}

export function modKey(e: KeyboardEvent): boolean {
  return e.metaKey || e.ctrlKey;
}
