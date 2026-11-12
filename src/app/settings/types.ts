/** Settings panel shared ids (#81 / #177). */
export type SettingsTabId =
  | "appearance"
  | "editor"
  | "weather"
  | "news"
  | "ai"
  | "voice"
  | "board"
  | "system"
  | "vault";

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

/** Section → top-level tab (#177). Keep in sync with SettingsPanel catalog `tab:`. */
export const SETTINGS_SECTION_TAB: Record<SettingsSectionId, SettingsTabId> = {
  appearance: "appearance",
  language: "appearance",
  editor: "editor",
  weather: "weather",
  news: "news",
  assist: "ai",
  profile: "ai",
  commands: "ai",
  dictation: "voice",
  readAloud: "voice",
  board: "board",
  background: "system",
  updates: "system",
  onboarding: "system",
  capture: "system",
  templates: "vault",
  git: "vault",
  export: "vault",
  remoteMedia: "vault",
  backups: "vault",
  vaultImport: "vault",
  vaultHealth: "vault",
};

export const SETTINGS_TABS: { id: SettingsTabId; labelKey: string }[] = [
  { id: "appearance", labelKey: "settings.tabAppearance" },
  { id: "editor", labelKey: "settings.tabEditor" },
  { id: "weather", labelKey: "settings.tabWeather" },
  { id: "news", labelKey: "settings.tabNews" },
  { id: "ai", labelKey: "settings.tabAi" },
  { id: "voice", labelKey: "settings.tabVoice" },
  { id: "board", labelKey: "settings.tabBoard" },
  { id: "system", labelKey: "settings.tabSystem" },
  { id: "vault", labelKey: "settings.tabVault" },
];
