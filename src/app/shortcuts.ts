import type { TFunction } from "i18next";

export type ShortcutEntry = {
  keys: string;
  action: string;
};

/** Display strings use ⌘; Windows/Linux users map Meta→Ctrl in the help copy. */
export function getAppShortcuts(t: TFunction): ShortcutEntry[] {
  return [
    { keys: "⌘N", action: t("shortcuts.newNote") },
    { keys: "⌘⇧N", action: t("shortcuts.quickCapture") },
    { keys: "⌘⇧D", action: t("shortcuts.dailyNote") },
    { keys: "⌘⇧W", action: t("shortcuts.weeklyNote") },
    { keys: "Mic", action: t("shortcuts.audioNote") },
    { keys: "Mic", action: t("shortcuts.dictate") },
    { keys: "OS", action: t("shortcuts.systemDictation") },
    { keys: "⌘S", action: t("shortcuts.saveNote") },
    { keys: "⌘F", action: t("shortcuts.find") },
    { keys: "⌘G", action: t("shortcuts.findNext") },
    { keys: "⌘⇧G", action: t("shortcuts.findPrev") },
    { keys: "⌘⌥G", action: t("shortcuts.goToLine") },
    { keys: "⌘P", action: t("shortcuts.quickOpen") },
    { keys: "⌘⇧F", action: t("shortcuts.search") },
    { keys: "⌘⇧T", action: t("shortcuts.taskInbox") },
    { keys: "⌘⇧K", action: t("shortcuts.voiceCommand") },
    { keys: "⌘K", action: t("shortcuts.shortcutsHelp") },
    { keys: "⌘B", action: t("shortcuts.bold") },
    { keys: "⌘I", action: t("shortcuts.italic") },
    { keys: "⌘K", action: t("shortcuts.insertLink") },
    { keys: "⌘⇧8", action: t("shortcuts.bulletList") },
    { keys: "Due", action: t("shortcuts.dueRepeat") },
    { keys: "ICS", action: t("shortcuts.ics") },
    { keys: "⌘↵", action: t("shortcuts.toggleChecklist") },
    { keys: "Esc", action: t("shortcuts.closePalette") },
  ];
}

export function modKey(e: KeyboardEvent): boolean {
  return e.metaKey || e.ctrlKey;
}
