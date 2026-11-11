/** Settings panel shared ids (#81). */
export type SettingsTabId = "general" | "ai" | "system" | "vault";

export type SettingsSectionId =
  | "appearance"
  | "language"
  | "onboarding"
  | "editor"
  | "commands"
  | "board"
  | "assist"
  | "profile"
  | "dictation"
  | "readAloud"
  | "background"
  | "templates"
  | "git"
  | "export"
  | "remoteMedia"
  | "backups"
  | "vaultHealth"
  | "vaultImport"
  | "updates"
  | "capture"
  | "weather"
  | "news";

export const SETTINGS_TABS: { id: SettingsTabId; labelKey: string }[] = [
  { id: "general", labelKey: "settings.tabGeneral" },
  { id: "ai", labelKey: "settings.tabAi" },
  { id: "system", labelKey: "settings.tabSystem" },
  { id: "vault", labelKey: "settings.tabVault" },
];
