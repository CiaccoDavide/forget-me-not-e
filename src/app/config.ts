import { invoke } from "@tauri-apps/api/core";
import {
  normalizeInsightMapMode,
  type InsightMapMode,
} from "../insight/graphFilter";
import {
  normalizeUiLocale,
  type UiLocale,
} from "../i18n/locales";
import {
  applyAppearance,
  applyTheme,
  normalizeAccentColor,
  normalizeEditorFont,
  normalizePreviewFont,
  normalizeTheme,
  normalizeThemePolicy,
  normalizeUiFont,
  parseScheduleHm,
  type AppTheme,
  type ThemePolicy,
  type EditorFontId,
  type PreviewFontId,
  type UiFontId,
} from "./appearance";

export type {
  UiLocale,
  AppTheme,
  ThemePolicy,
  EditorFontId,
  PreviewFontId,
  UiFontId,
  InsightMapMode,
};
export { normalizeUiLocale, applyTheme, applyAppearance, normalizeInsightMapMode };
export {
  normalizeTheme,
  normalizeUiFont,
  normalizeEditorFont,
  normalizePreviewFont,
  normalizeAccentColor,
} from "./appearance";

export const STT_LANGUAGES = [
  "en",
  "it",
  "es",
  "fr",
  "de",
  "pt",
  "nl",
  "pl",
  "ja",
  "ko",
  "zh",
  "ar",
  "auto",
] as const;

export type SttLanguage = (typeof STT_LANGUAGES)[number];

export function normalizeSttLanguage(
  value: string | null | undefined,
): SttLanguage {
  const v = value?.trim().toLowerCase();
  if (v === "it" || v === "italian") return "it";
  if (v === "es" || v === "spanish") return "es";
  if (v === "fr" || v === "french") return "fr";
  if (v === "de" || v === "german") return "de";
  if (v === "pt" || v === "portuguese") return "pt";
  if (v === "nl" || v === "dutch") return "nl";
  if (v === "pl" || v === "polish") return "pl";
  if (v === "ja" || v === "japanese") return "ja";
  if (v === "ko" || v === "korean") return "ko";
  if (
    v === "zh" ||
    v === "zh-cn" ||
    v === "zh-hans" ||
    v === "zh_hans" ||
    v === "chinese"
  ) {
    return "zh";
  }
  if (v === "ar" || v === "arabic") return "ar";
  if (v === "auto") return "auto";
  return "en";
}

export const STT_WHISPER_SIZES = ["tiny", "base", "small"] as const;
export type SttWhisperSize = (typeof STT_WHISPER_SIZES)[number];

export function normalizeSttWhisperSize(
  value: string | null | undefined,
): SttWhisperSize {
  const v = value?.trim().toLowerCase();
  if (v === "tiny") return "tiny";
  if (v === "small") return "small";
  return "base";
}

export type FocusMarkTaskDone = "ask" | "always" | "never";

export function normalizeFocusMarkTaskDone(
  value: string | null | undefined,
): FocusMarkTaskDone {
  const v = value?.trim().toLowerCase();
  if (v === "always" || v === "never") return v;
  return "ask";
}

export type AppConfig = {
  clientId: string | null;
  runInBackground: boolean;
  launchAgentReminders: boolean;
  notificationPollMinutes: number;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  recentVaults: string[];
  theme: AppTheme;
  /** fixed | system | schedule (#123). */
  themePolicy: ThemePolicy;
  themeLight: AppTheme;
  themeDark: AppTheme;
  themeScheduleLightAt: string;
  themeScheduleDarkAt: string;
  uiFont: UiFontId;
  editorFont: EditorFontId;
  previewFont: PreviewFontId;
  accentColor: string | null;
  focusWorkMinutes: number;
  focusBreakMinutes: number;
  focusCountdownMinutes: number;
  focusSessionLog: boolean;
  /** When a note-linked Focus block ends on a checklist line. */
  focusMarkTaskDone: FocusMarkTaskDone;
  focusSoundsEnabled: boolean;
  focusAmbientEnabled: boolean;
  sttLanguage: SttLanguage;
  sttWhisperSize: SttWhisperSize;
  uiLocale: UiLocale;
  assistBackend: "cactus" | "llama" | string;
  assistModelId: string;
  assistWebEnabled: boolean;
  /** Allow Assist to propose vault actions (always confirm). Default false. */
  assistActionsEnabled: boolean;
  assistLlamaEnabled: boolean;
  assistLlamaModel: string;
  backupEnabled: boolean;
  backupFolder: string | null;
  backupIntervalHours: number;
  backupRetain: number;
  backupLastAtMs: number | null;
  uiDensity: "comfortable" | "compact";
  customCssPath: string | null;
  lastSeenVersion: string | null;
  editorSpellcheck: boolean;
  /** Hover preview of wiki link targets (#107). */
  wikiPeekEnabled: boolean;
  /** Phones: ask before model downloads on mobile data (#186). */
  modelsWifiOnly: boolean;
  /** Phones: heavy Assist recipes ask first when not charging (#187). */
  heavyRecipesChargingOnly: boolean;
  githubReleasesRepo: string | null;
  briefShowOnOpen: boolean;
  briefDismissedDay: string | null;
  /** JSON of brief section order/visibility (#126). */
  briefSections: string | null;
  briefHideEmpty: boolean;
  /** JSON array of pinned mainMode ids (#127). */
  pinnedModes: string | null;
  navLabels: boolean;
  /** Auto-run Needle mid-confidence commands; deletions still confirm. */
  needleAutoAllow: boolean;
  insightMapMode: InsightMapMode;
  insightMapTag: string | null;
  insightMapFolder: string | null;
  /** Weather city label; null = weather off (#99). */
  weatherPlaceLabel: string | null;
  weatherLatitude: number | null;
  weatherLongitude: number | null;
  weatherUnits: "celsius" | "fahrenheit";
  /** Extra saved Weather places (#153); Brief uses the primary scalar fields. */
  weatherSavedPlaces: { label: string; latitude: number; longitude: number }[];
  /** Weather map opt-in (#157): radar / satellite / forecast-field hosts. */
  weatherMapEnabled: boolean;
  /** OS-global ⌘⇧N while hidden; default false (#96). */
  globalQuickCapture: boolean;
  /** Daily note rollover (#114): off | ask | always. */
  rolloverMode: "off" | "ask" | "always";
  rolloverLookbackDays: number;
  rolloverStyle: "move" | "copy";
  /** Day key when auto rollover already ran. */
  rolloverDoneDay: string | null;
};

export function normalizeUiDensity(
  value: string | null | undefined,
): "comfortable" | "compact" {
  return value?.trim().toLowerCase() === "compact"
    ? "compact"
    : "comfortable";
}

export async function getAppConfig(): Promise<AppConfig> {
  const raw = await invoke<{
    theme?: string;
    uiFont?: string | null;
    editorFont?: string | null;
    previewFont?: string | null;
    accentColor?: string | null;
    focusWorkMinutes?: number;
    focusBreakMinutes?: number;
    focusCountdownMinutes?: number;
    focusSessionLog?: boolean;
    focusMarkTaskDone?: string;
    focusSoundsEnabled?: boolean;
    focusAmbientEnabled?: boolean;
    sttLanguage?: string;
    sttWhisperSize?: string;
    uiLocale?: string;
    assistBackend?: string;
    assistModelId?: string;
    assistWebEnabled?: boolean;
    assistActionsEnabled?: boolean;
    assistLlamaEnabled?: boolean;
    assistLlamaModel?: string;
    backupEnabled?: boolean;
    backupFolder?: string | null;
    backupIntervalHours?: number;
    backupRetain?: number;
    backupLastAtMs?: number | null;
    uiDensity?: string;
    customCssPath?: string | null;
    lastSeenVersion?: string | null;
    editorSpellcheck?: boolean;
    wikiPeekEnabled?: boolean;
    modelsWifiOnly?: boolean;
    heavyRecipesChargingOnly?: boolean;
    githubReleasesRepo?: string | null;
    briefShowOnOpen?: boolean;
    briefDismissedDay?: string | null;
    briefSections?: string | null;
    briefHideEmpty?: boolean;
    pinnedModes?: string | null;
    navLabels?: boolean;
    needleAutoAllow?: boolean;
    insightMapMode?: string;
    insightMapTag?: string | null;
    insightMapFolder?: string | null;
    weatherPlaceLabel?: string | null;
    weatherLatitude?: number | null;
    weatherLongitude?: number | null;
    weatherUnits?: string | null;
    weatherSavedPlaces?: {
      label: string;
      latitude: number;
      longitude: number;
    }[];
    weatherMapEnabled?: boolean;
    globalQuickCapture?: boolean;
    rolloverMode?: string;
    rolloverLookbackDays?: number;
    rolloverStyle?: string;
    rolloverDoneDay?: string | null;
    themePolicy?: string;
    themeLight?: string;
    themeDark?: string;
    themeScheduleLightAt?: string;
    themeScheduleDarkAt?: string;
    clientId: string | null;
    runInBackground: boolean;
    launchAgentReminders: boolean;
    notificationPollMinutes: number;
    quietHoursStart: string | null;
    quietHoursEnd: string | null;
    recentVaults: string[];
  }>("get_app_config");
  return {
    ...raw,
    theme: normalizeTheme(raw.theme),
    themePolicy: normalizeThemePolicy(raw.themePolicy),
    themeLight: normalizeTheme(raw.themeLight ?? "light"),
    themeDark: normalizeTheme(raw.themeDark ?? "dark"),
    themeScheduleLightAt: (() => {
      const n = parseScheduleHm(raw.themeScheduleLightAt);
      if (n == null) return "07:00";
      const h = Math.floor(n / 60);
      const m = n % 60;
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    })(),
    themeScheduleDarkAt: (() => {
      const n = parseScheduleHm(raw.themeScheduleDarkAt);
      if (n == null) return "19:00";
      const h = Math.floor(n / 60);
      const m = n % 60;
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    })(),
    uiFont: normalizeUiFont(raw.uiFont),
    editorFont: normalizeEditorFont(raw.editorFont),
    previewFont: normalizePreviewFont(raw.previewFont),
    accentColor: normalizeAccentColor(raw.accentColor),
    focusWorkMinutes: raw.focusWorkMinutes ?? 25,
    focusBreakMinutes: raw.focusBreakMinutes ?? 5,
    focusCountdownMinutes: raw.focusCountdownMinutes ?? 10,
    focusSessionLog: raw.focusSessionLog !== false,
    focusMarkTaskDone: normalizeFocusMarkTaskDone(raw.focusMarkTaskDone),
    focusSoundsEnabled: raw.focusSoundsEnabled !== false,
    focusAmbientEnabled: raw.focusAmbientEnabled === true,
    sttLanguage: normalizeSttLanguage(raw.sttLanguage),
    sttWhisperSize: normalizeSttWhisperSize(raw.sttWhisperSize),
    uiLocale: normalizeUiLocale(raw.uiLocale),
    assistBackend: raw.assistBackend === "llama" ? "llama" : "cactus",
    assistModelId: raw.assistModelId ?? "LiquidAI/LFM2-VL-450M",
    assistWebEnabled: raw.assistWebEnabled === true,
    assistActionsEnabled: raw.assistActionsEnabled === true,
    assistLlamaEnabled: raw.assistLlamaEnabled === true,
    assistLlamaModel:
      raw.assistLlamaModel ?? "smollm2-360m-instruct-q4_k_m.gguf",
    backupEnabled: raw.backupEnabled === true,
    backupFolder: raw.backupFolder?.trim() ? raw.backupFolder : null,
    backupIntervalHours: Math.min(
      168,
      Math.max(1, raw.backupIntervalHours ?? 24),
    ),
    backupRetain: Math.min(50, Math.max(1, raw.backupRetain ?? 7)),
    backupLastAtMs:
      typeof raw.backupLastAtMs === "number" ? raw.backupLastAtMs : null,
    uiDensity: normalizeUiDensity(raw.uiDensity),
    customCssPath: raw.customCssPath?.trim() ? raw.customCssPath : null,
    lastSeenVersion: raw.lastSeenVersion?.trim()
      ? raw.lastSeenVersion.trim()
      : null,
    editorSpellcheck: raw.editorSpellcheck !== false,
    wikiPeekEnabled: raw.wikiPeekEnabled !== false,
    modelsWifiOnly: raw.modelsWifiOnly !== false,
    heavyRecipesChargingOnly: raw.heavyRecipesChargingOnly === true,
    githubReleasesRepo: raw.githubReleasesRepo?.trim()
      ? raw.githubReleasesRepo.trim()
      : null,
    briefShowOnOpen: raw.briefShowOnOpen !== false,
    briefDismissedDay: raw.briefDismissedDay?.trim()
      ? raw.briefDismissedDay.trim()
      : null,
    briefSections: raw.briefSections?.trim() ? raw.briefSections.trim() : null,
    briefHideEmpty: raw.briefHideEmpty === true,
    pinnedModes: raw.pinnedModes?.trim() ? raw.pinnedModes.trim() : null,
    navLabels: raw.navLabels === true,
    needleAutoAllow: raw.needleAutoAllow === true,
    insightMapMode: normalizeInsightMapMode(raw.insightMapMode),
    insightMapTag: raw.insightMapTag?.trim()
      ? raw.insightMapTag.trim()
      : null,
    insightMapFolder: raw.insightMapFolder?.trim()
      ? raw.insightMapFolder.trim()
      : null,
    weatherPlaceLabel: raw.weatherPlaceLabel?.trim()
      ? raw.weatherPlaceLabel.trim()
      : null,
    weatherLatitude:
      typeof raw.weatherLatitude === "number" ? raw.weatherLatitude : null,
    weatherLongitude:
      typeof raw.weatherLongitude === "number" ? raw.weatherLongitude : null,
    weatherUnits:
      raw.weatherUnits === "fahrenheit" ? "fahrenheit" : "celsius",
    weatherSavedPlaces: Array.isArray(raw.weatherSavedPlaces)
      ? raw.weatherSavedPlaces.filter(
          (p) =>
            p &&
            typeof p.label === "string" &&
            p.label.trim() &&
            typeof p.latitude === "number" &&
            typeof p.longitude === "number",
        )
      : [],
    weatherMapEnabled: raw.weatherMapEnabled === true,
    globalQuickCapture: raw.globalQuickCapture === true,
    rolloverMode:
      raw.rolloverMode === "ask" || raw.rolloverMode === "always"
        ? raw.rolloverMode
        : "off",
    rolloverLookbackDays: Math.min(
      30,
      Math.max(
        1,
        typeof raw.rolloverLookbackDays === "number"
          ? Math.round(raw.rolloverLookbackDays)
          : 7,
      ),
    ),
    rolloverStyle: raw.rolloverStyle === "copy" ? "copy" : "move",
    rolloverDoneDay: raw.rolloverDoneDay?.trim()
      ? raw.rolloverDoneDay.trim()
      : null,
  };
}

export async function setInsightMapPrefs(opts: {
  mode: InsightMapMode;
  tag: string | null;
  folder: string | null;
}): Promise<void> {
  await invoke("set_insight_map_prefs", {
    mode: opts.mode,
    tag: opts.tag,
    folder: opts.folder,
  });
}

export async function setBackupPrefs(opts: {
  enabled: boolean;
  folder: string | null;
  intervalHours: number;
  retain: number;
}): Promise<void> {
  await invoke("set_backup_prefs", {
    enabled: opts.enabled,
    folder: opts.folder,
    intervalHours: opts.intervalHours,
    retain: opts.retain,
  });
}

export async function setNeedleAutoAllow(enabled: boolean): Promise<void> {
  await invoke("set_needle_auto_allow", { enabled });
}

export async function setAssistActionsEnabled(enabled: boolean): Promise<void> {
  await invoke("set_assist_actions_enabled", { enabled });
}

export async function runVaultBackup(opts?: {
  folder?: string | null;
  retain?: number;
}): Promise<string> {
  return invoke<string>("run_vault_backup", {
    folder: opts?.folder ?? null,
    retain: opts?.retain ?? null,
  });
}

export async function setFocusPrefs(opts: {
  workMinutes: number;
  breakMinutes: number;
  countdownMinutes: number;
}): Promise<void> {
  await invoke("set_focus_prefs", {
    workMinutes: opts.workMinutes,
    breakMinutes: opts.breakMinutes,
    countdownMinutes: opts.countdownMinutes,
  });
}

export async function setFocusSessionLog(enabled: boolean): Promise<void> {
  await invoke("set_focus_session_log", { enabled });
}

export async function setFocusMarkTaskDone(
  mode: FocusMarkTaskDone,
): Promise<void> {
  await invoke("set_focus_mark_task_done", { mode });
}

export async function setFocusSoundPrefs(opts: {
  soundsEnabled: boolean;
  ambientEnabled: boolean;
}): Promise<void> {
  await invoke("set_focus_sound_prefs", {
    soundsEnabled: opts.soundsEnabled,
    ambientEnabled: opts.ambientEnabled,
  });
}

export async function appendFocusSession(opts: {
  mode: string;
  minutes: number;
  notePath?: string | null;
}): Promise<void> {
  await invoke("append_focus_session", {
    mode: opts.mode,
    minutes: opts.minutes,
    notePath: opts.notePath ?? null,
  });
}

export type FocusSessionEntry = {
  ts: string;
  mode: string;
  minutes: number;
  notePath?: string | null;
};

export async function listFocusSessions(
  limit = 80,
): Promise<FocusSessionEntry[]> {
  return invoke<FocusSessionEntry[]>("list_focus_sessions", { limit });
}

export async function setFocusEnd(opts: {
  endAtMs: number;
  label: string;
  notePath?: string | null;
}): Promise<void> {
  await invoke("set_focus_end", {
    endAtMs: opts.endAtMs,
    label: opts.label,
    notePath: opts.notePath ?? null,
  });
}

export async function clearFocusEnd(): Promise<void> {
  await invoke("clear_focus_end");
}

export async function setTrayTooltip(tooltip: string): Promise<void> {
  await invoke("set_tray_tooltip", { tooltip });
}

export async function setTheme(theme: AppTheme): Promise<void> {
  await invoke("set_theme", { theme });
}

export async function setThemePolicy(opts: {
  policy: ThemePolicy;
  themeLight: AppTheme;
  themeDark: AppTheme;
  scheduleLightAt: string;
  scheduleDarkAt: string;
}): Promise<void> {
  await invoke("set_theme_policy", {
    policy: opts.policy,
    themeLight: opts.themeLight,
    themeDark: opts.themeDark,
    scheduleLightAt: opts.scheduleLightAt,
    scheduleDarkAt: opts.scheduleDarkAt,
  });
}

export async function setAppearance(opts: {
  theme: AppTheme;
  uiFont: UiFontId;
  editorFont: EditorFontId;
  previewFont: PreviewFontId;
  accentColor: string | null;
}): Promise<void> {
  await invoke("set_appearance", {
    theme: opts.theme,
    uiFont: opts.uiFont,
    editorFont: opts.editorFont,
    previewFont: opts.previewFont,
    accentColor: opts.accentColor,
  });
}

export async function setUiDensity(
  density: "comfortable" | "compact",
): Promise<void> {
  await invoke("set_ui_density", { density });
}

export async function setCustomCssPath(path: string | null): Promise<void> {
  await invoke("set_custom_css_path", { path });
}

export async function setLastSeenVersion(version: string): Promise<void> {
  await invoke("set_last_seen_version", { version });
}

export async function setHeavyRecipesChargingOnly(enabled: boolean): Promise<void> {
  await invoke("set_heavy_recipes_charging_only", { enabled });
}

export async function setModelsWifiOnly(enabled: boolean): Promise<void> {
  await invoke("set_models_wifi_only", { enabled });
}

export async function setWikiPeekEnabled(enabled: boolean): Promise<void> {
  await invoke("set_wiki_peek_enabled", { enabled });
}

export async function setEditorSpellcheck(enabled: boolean): Promise<void> {
  await invoke("set_editor_spellcheck", { enabled });
}

export async function setGithubReleasesRepo(
  repo: string | null,
): Promise<void> {
  await invoke("set_github_releases_repo", { repo });
}

export async function setBriefPrefs(opts: {
  showOnOpen: boolean;
  dismissedDay: string | null;
  sectionsJson?: string | null;
  hideEmpty?: boolean | null;
}): Promise<void> {
  await invoke("set_brief_prefs", {
    showOnOpen: opts.showOnOpen,
    dismissedDay: opts.dismissedDay,
    briefSections: opts.sectionsJson === undefined ? null : opts.sectionsJson,
    briefHideEmpty: opts.hideEmpty === undefined ? null : opts.hideEmpty,
  });
}

export async function setPinnedModesPrefs(opts: {
  pinnedModesJson?: string | null;
  navLabels?: boolean | null;
}): Promise<void> {
  await invoke("set_pinned_modes", {
    pinnedModes:
      opts.pinnedModesJson === undefined ? null : opts.pinnedModesJson,
    navLabels: opts.navLabels === undefined ? null : opts.navLabels,
  });
}

export async function setRolloverPrefs(opts: {
  mode: "off" | "ask" | "always";
  lookbackDays: number;
  style: "move" | "copy";
  doneDay?: string | null;
}): Promise<void> {
  await invoke("set_rollover_prefs", {
    mode: opts.mode,
    lookbackDays: opts.lookbackDays,
    style: opts.style,
    doneDay: opts.doneDay === undefined ? null : opts.doneDay,
  });
}

export type GithubReleaseInfo = {
  tagName: string;
  name: string;
  htmlUrl: string;
  publishedAt?: string | null;
};

export async function checkGithubRelease(
  repo: string,
): Promise<GithubReleaseInfo> {
  return invoke<GithubReleaseInfo>("check_github_release", { repo });
}

export async function readTextFile(path: string): Promise<string> {
  return invoke<string>("read_text_file", { path });
}

export async function writeTextFile(
  path: string,
  contents: string,
): Promise<void> {
  await invoke("write_text_file", { path, contents });
}

export async function setSttLanguage(language: SttLanguage): Promise<void> {
  await invoke("set_stt_language", { language });
}

export async function setSttWhisperSize(size: SttWhisperSize): Promise<void> {
  await invoke("set_stt_whisper_size", { size });
}

export async function setUiLocale(locale: UiLocale): Promise<void> {
  await invoke("set_ui_locale", { locale });
}

export async function setRunInBackground(enabled: boolean): Promise<void> {
  await invoke("set_run_in_background", { enabled });
}

export async function setGlobalQuickCapture(enabled: boolean): Promise<void> {
  await invoke("set_global_quick_capture", { enabled });
}

export async function setLaunchAgentReminders(enabled: boolean): Promise<void> {
  await invoke("set_launch_agent_reminders", { enabled });
}

export async function setNotificationPrefs(opts: {
  pollMinutes: number;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
}): Promise<void> {
  await invoke("set_notification_prefs", {
    pollMinutes: opts.pollMinutes,
    quietHoursStart: opts.quietHoursStart,
    quietHoursEnd: opts.quietHoursEnd,
  });
}
