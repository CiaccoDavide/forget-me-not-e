/**
 * Maps capability keys to where the UI cares about them (#137).
 * Keeps every key referenced so new flags don't sit unused.
 */
import type { CapabilityKey } from "./platform";

export const CAPABILITY_UI: Record<
  CapabilityKey,
  { area: string; whenFalse: "hide" | "disable" }
> = {
  tray: { area: "settings.background", whenFalse: "hide" },
  globalShortcut: { area: "settings.background", whenFalse: "hide" },
  backgroundAgent: { area: "settings.background", whenFalse: "hide" },
  sidecars: { area: "settings.ai", whenFalse: "hide" },
  assist: { area: "settings.assist", whenFalse: "hide" },
  dictation: { area: "settings.dictation", whenFalse: "hide" },
  readAloud: { area: "settings.readAloud", whenFalse: "hide" },
  needle: { area: "settings.commands", whenFalse: "hide" },
  gitSync: { area: "sync", whenFalse: "hide" },
  s3Media: { area: "settings.vault.remoteMedia", whenFalse: "hide" },
  revealInFileManager: { area: "note.reveal", whenFalse: "hide" },
  multiWindow: { area: "shell.windows", whenFalse: "hide" },
  folderPicker: { area: "vaultGate.pickFolder", whenFalse: "hide" },
  printToPdf: { area: "export.pdf", whenFalse: "hide" },
  hover: { area: "css.hover", whenFalse: "disable" },
  physicalKeyboard: { area: "shortcuts", whenFalse: "disable" },
  shareTarget: { area: "android.share", whenFalse: "hide" },
  scheduledNotifications: { area: "settings.notifications", whenFalse: "hide" },
};
