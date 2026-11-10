import type { TFunction } from "i18next";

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
    { keys: "⌘N", action: t("shortcuts.newNote") },
    { keys: "⌘⇧N", action: t("shortcuts.quickCapture") },
    { keys: "⌘⇧D", action: t("shortcuts.dailyNote") },
    { keys: "⌘⇧W", action: t("shortcuts.weeklyNote") },
    { keys: "Mic", action: t("shortcuts.audioNote"), gesture: true },
    { keys: "Mic", action: t("shortcuts.dictate"), gesture: true },
    { keys: "OS", action: t("shortcuts.systemDictation"), gesture: true },
    { keys: "⌘S", action: t("shortcuts.saveNote") },
    { keys: "⌘F", action: t("shortcuts.find") },
    { keys: "⌘G", action: t("shortcuts.findNext") },
    { keys: "⌘⇧G", action: t("shortcuts.findPrev") },
    { keys: "⌘⌥G", action: t("shortcuts.goToLine") },
    { keys: "⌘P", action: t("shortcuts.quickOpen") },
    { keys: "⌘,", action: t("shortcuts.openSettings") },
    { keys: "⌘1–6", action: t("shortcuts.switchViews") },
    { keys: "⌘\\", action: t("shortcuts.toggleSidebar") },
    { keys: "⌘[", action: t("shortcuts.navBack") },
    { keys: "⌘]", action: t("shortcuts.navForward") },
    { keys: "⌘⇧F", action: t("shortcuts.search") },
    { keys: "⌘⇧T", action: t("shortcuts.taskInbox") },
    { keys: "⌘⇧K", action: t("shortcuts.voiceCommand") },
    { keys: "⌘⇧A", action: t("shortcuts.assist") },
    { keys: "⌘⇧R", action: t("shortcuts.readableMode") },
    { keys: "⌘⌥R", action: t("shortcuts.readAloud") },
    { keys: "⌘⌥Z", action: t("shortcuts.zenMode") },
    { keys: "⌘L", action: t("shortcuts.holdDictate") },
    { keys: "⌘⇧L", action: t("shortcuts.holdCommand") },
    { keys: "⌘K", action: t("shortcuts.shortcutsHelp") },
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
