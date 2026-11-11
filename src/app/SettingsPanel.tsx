import { getVersion } from "@tauri-apps/api/app";
import { cancelModelDownload } from "./downloads";
import { tabKeyIndex } from "../ui/tabKeys";
import { pickFolderPath, pickOpenPath, pickSavePath } from "./pickFile";
import { open } from "@tauri-apps/plugin-dialog";
import { isPermissionGranted } from "@tauri-apps/plugin-notification";
import { ArrowLeft, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type CapabilityKey,
  getCapabilities,
  hasCapability,
} from "./platform";
import {
  ensureWhisperModel,
  onWhisperModelProgress,
} from "../dictation/api";
import {
  assistCatalog,
  assistHardware,
  formatModelSize,
  type AssistHardware,
  assistSetPrefs,
  assistStatus,
  builtinRecipes,
  ensureAssistCactus,
  ensureAssistLlama,
  loadUserRecipes,
  newUserRecipeId,
  onAssistModelProgress,
  onAssistRuntimeProgress,
  parseRecipesImport,
  saveUserRecipes,
  type AssistCatalogEntry,
  type AssistRecipe,
  type AssistStatus,
} from "../assist";
import {
  ensureNeedleRuntime,
  needleStatus,
  onNeedleRuntimeProgress,
  type NeedleStatus,
} from "../commands";
import {
  changeUiLocale,
  UI_LOCALE_LABELS,
  UI_LOCALES,
  type UiLocale,
} from "../i18n";
import {
  batchExportHtmlZip,
  resolveBatchNotes,
} from "../editor/batchExport";
import { publishStaticSite } from "../editor/publishSite";
import type { VaultIndex } from "../meta/types";
import { exportVaultZip } from "../sync/api";
import { ensureNotificationPermission } from "../tasks/notifications";
import { IconBtn } from "../ui/IconBtn";
import { useDialog } from "../ui/useDialog";
import { wikiTargetToPath } from "../meta/wiki";
import { absVaultPath, revealPath } from "./reveal";
import {
  localVault,
  mediaRemoteStatus,
  readSettings,
  trashPath,
  patchSettings,
} from "../vault/api";
import type {
  MediaRemoteStatus,
  NoteEntry,
  NoteTemplateEntry,
} from "../vault/types";
import { ImportWizard } from "../import";
import {
  countIssues,
  formatHealthReportMarkdown,
  pruneStaleSrsEntries,
  runVaultHealthCheck,
  stripBrokenAnchorsInBody,
  uniqueBrokenWikiTargets,
  type VaultHealthIssue,
  type VaultHealthReport,
} from "../vault/vaultHealth";
import { applyResolvedAppearance } from "./ThemeSync";
import {
  THEME_PRESETS,
  type AppTheme,
  type EditorFontId,
  type PreviewFontId,
  type ThemePolicy,
  type UiFontId,
} from "./appearance";
import {
  applyAppearance,
  checkGithubRelease,
  getAppConfig,
  setThemePolicy,
  listFocusSessions,
  readTextFile,
  runVaultBackup,
  setAppearance,
  setBackupPrefs,
  setCustomCssPath,
  setAssistActionsEnabled,
  setNeedleAutoAllow,
  setEditorSpellcheck,
  setFocusMarkTaskDone,
  setFocusSessionLog,
  setFocusSoundPrefs,
  type FocusMarkTaskDone,
  normalizeFocusMarkTaskDone,
  setBriefPrefs,
  setRolloverPrefs,
  setGithubReleasesRepo,
  setLaunchAgentReminders,
  setNotificationPrefs,
  setGlobalQuickCapture,
  setRunInBackground,
  setSttLanguage,
  setSttWhisperSize,
  setUiDensity,
  setUiLocale,
  writeTextFile,
  type FocusSessionEntry,
  type GithubReleaseInfo,
  type SttLanguage,
  type SttWhisperSize,
} from "./config";
import { applyCustomCss } from "./customCss";
import { compareSemver } from "./changelog";
import {
  SETTINGS_TABS,
  type SettingsSectionId,
  type SettingsTabId,
} from "./settings/types";
import { SettingsCtxProvider } from "./settings/SettingsCtx";
import { GeneralTab } from "./settings/GeneralTab";
import { AiTab } from "./settings/AiTab";
import { SystemTab } from "./settings/SystemTab";
import { VaultTab } from "./settings/VaultTab";

function sttLanguageLabel(lang: SttLanguage, autoLabel: string): string {
  if (lang === "auto") return autoLabel;
  if (lang === "zh") return UI_LOCALE_LABELS["zh-Hans"];
  return UI_LOCALE_LABELS[lang as UiLocale] ?? lang;
}

type Props = {
  onClose: () => void;
  /** Scroll/focus a settings section when opened (e.g. "readAloud"). */
  focusSection?: string | null;
  noteTemplate: string;
  onNoteTemplateChange: (template: string) => void;
  noteTemplates: NoteTemplateEntry[];
  defaultNoteTemplateId: string;
  onNoteTemplatesChange: (
    templates: NoteTemplateEntry[],
    defaultId: string,
    purposeIds?: {
      dailyNoteTemplateId?: string | null;
      weeklyNoteTemplateId?: string | null;
      quickCaptureTemplateId?: string | null;
      clippingTemplateId?: string | null;
    },
  ) => void | Promise<void>;
  /** Called after user Assist recipes are saved/imported. */
  onAssistRecipesChange?: () => void | Promise<void>;
  gitUserName: string;
  gitUserEmail: string;
  onGitIdentityChange: (name: string, email: string) => void | Promise<void>;
  fontSize: number;
  tabWidth: number;
  saveDebounceMs: number;
  onEditorPrefsChange: (prefs: {
    fontSize: number;
    tabWidth: number;
    saveDebounceMs: number;
  }) => void | Promise<void>;
  onOpenNote?: (path: string, opts?: { line?: number }) => void;
  onSpellcheckChange?: (enabled: boolean) => void;
  notes?: NoteEntry[];
  folders?: string[];
  vaultIndex?: VaultIndex;
  vaultPath?: string;
  /** Refresh sidebar note list after doctor creates/trashes files. */
  onNotesRefresh?: () => void | Promise<void>;
};

export function SettingsPanel({
  onClose,
  focusSection = null,
  noteTemplate: _noteTemplate,
  onNoteTemplateChange: _onNoteTemplateChange,
  noteTemplates,
  defaultNoteTemplateId,
  onNoteTemplatesChange,
  onAssistRecipesChange,
  gitUserName,
  gitUserEmail,
  onGitIdentityChange,
  fontSize,
  tabWidth,
  saveDebounceMs,
  onEditorPrefsChange,
  onOpenNote,
  onSpellcheckChange,
  notes = [],
  folders = [],
  vaultIndex,
  vaultPath = "",
  onNotesRefresh,
}: Props) {
  const { t, i18n } = useTranslation();
  const { confirm, dialog } = useDialog();
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);
  const [templatesDraft, setTemplatesDraft] =
    useState<NoteTemplateEntry[]>(noteTemplates);
  const [defaultTemplateId, setDefaultTemplateId] = useState(
    defaultNoteTemplateId,
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    defaultNoteTemplateId || noteTemplates[0]?.id || "default",
  );
  const [dailyTemplateId, setDailyTemplateId] = useState("");
  const [weeklyTemplateId, setWeeklyTemplateId] = useState("");
  const [quickCaptureTemplateId, setQuickCaptureTemplateId] = useState("");
  const [clippingTemplateId, setClippingTemplateId] = useState("");
  const [gitNameDraft, setGitNameDraft] = useState(gitUserName);
  const [gitEmailDraft, setGitEmailDraft] = useState(gitUserEmail);
  const [sessions, setSessions] = useState<FocusSessionEntry[]>([]);
  const [runInBackground, setRunInBackgroundState] = useState(true);
  const [globalQuickCapture, setGlobalQuickCaptureState] = useState(false);
  const [launchAgentReminders, setLaunchAgentRemindersState] = useState(false);
  const [pollMinutes, setPollMinutes] = useState(3);
  const [quietStart, setQuietStart] = useState("");
  const [quietEnd, setQuietEnd] = useState("");
  const [notifGranted, setNotifGranted] = useState<boolean | null>(null);
  const [theme, setThemeState] = useState<AppTheme>("dark");
  const [themePolicy, setThemePolicyState] = useState<ThemePolicy>("fixed");
  const [themeLight, setThemeLight] = useState<AppTheme>("light");
  const [themeDark, setThemeDark] = useState<AppTheme>("dark");
  const [themeScheduleLightAt, setThemeScheduleLightAt] = useState("07:00");
  const [themeScheduleDarkAt, setThemeScheduleDarkAt] = useState("19:00");
  const [uiFont, setUiFontState] = useState<UiFontId>("geist");
  const [editorFont, setEditorFontState] = useState<EditorFontId>("geist-mono");
  const [previewFont, setPreviewFontState] =
    useState<PreviewFontId>("default");
  const [accentColor, setAccentColorState] = useState<string | null>(null);
  const [accentDraft, setAccentDraft] = useState("#8eb4d8");
  const [uiLocale, setUiLocaleState] = useState<UiLocale>("en");
  const [sttLanguage, setSttLanguageState] = useState<SttLanguage>("en");
  const [sttWhisperSize, setSttWhisperSizeState] =
    useState<SttWhisperSize>("base");
  const [sttBusy, setSttBusy] = useState(false);
  const [sttProgress, setSttProgress] = useState<string | null>(null);
  const [needle, setNeedle] = useState<NeedleStatus | null>(null);
  const [needleBusy, setNeedleBusy] = useState(false);
  const [needleProgress, setNeedleProgress] = useState<string | null>(null);
  const [needleAutoAllow, setNeedleAutoAllowState] = useState(false);
  const [boardCompleteToDone, setBoardCompleteToDoneState] = useState(false);
  const [assist, setAssist] = useState<AssistStatus | null>(null);
  const [assistCatalogEntries, setAssistCatalogEntries] = useState<
    AssistCatalogEntry[]
  >([]);
  const [assistBusy, setAssistBusy] = useState(false);
  const [hardware, setHardware] = useState<AssistHardware | null>(null);
  const [assistProgress, setAssistProgress] = useState<string | null>(null);
  const [assistPersistConversations, setAssistPersistConversations] =
    useState(true);
  const [assistActionsEnabled, setAssistActionsEnabledState] = useState(false);
  const [recipesDraft, setRecipesDraft] = useState<AssistRecipe[]>([]);
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [recipesBusy, setRecipesBusy] = useState(false);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [focusSessionLog, setFocusSessionLogState] = useState(true);
  const [focusMarkTaskDone, setFocusMarkTaskDoneState] =
    useState<FocusMarkTaskDone>("ask");
  const [focusSoundsEnabled, setFocusSoundsEnabled] = useState(true);
  const [focusAmbientEnabled, setFocusAmbientEnabled] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchMode, setBatchMode] = useState<"folder" | "tag" | "all">("folder");
  const [batchFolder, setBatchFolder] = useState("");
  const [batchTag, setBatchTag] = useState("");
  const [publishBusy, setPublishBusy] = useState(false);
  const [s3Bucket, setS3Bucket] = useState("");
  const [s3Prefix, setS3Prefix] = useState("media/");
  const [s3Region, setS3Region] = useState("");
  const [s3UrlBase, setS3UrlBase] = useState("");
  const [s3Status, setS3Status] = useState<MediaRemoteStatus | null>(null);
  const [s3Busy, setS3Busy] = useState(false);
  const [backupEnabled, setBackupEnabled] = useState(false);
  const [backupFolder, setBackupFolder] = useState("");
  const [backupIntervalHours, setBackupIntervalHours] = useState(24);
  const [backupRetain, setBackupRetain] = useState(7);
  const [backupLastAtMs, setBackupLastAtMs] = useState<number | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [uiDensity, setUiDensityState] = useState<"comfortable" | "compact">(
    "comfortable",
  );
  const [customCssPath, setCustomCssPathState] = useState("");
  const [editorSpellcheck, setEditorSpellcheckState] = useState(true);
  const [releasesRepo, setReleasesRepo] = useState("");
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<GithubReleaseInfo | null>(null);
  const [importWizardOpen, setImportWizardOpen] = useState(false);
  const [healthBusy, setHealthBusy] = useState(false);
  const [healthReport, setHealthReport] = useState<VaultHealthReport | null>(
    null,
  );
  const [inboxPathDraft, setInboxPathDraft] = useState("Inbox.md");
  const [captureToInbox, setCaptureToInbox] = useState(false);
  const [inboxFileBacklink, setInboxFileBacklink] = useState(true);
  const [captureStampSource, setCaptureStampSource] = useState(true);
  const [captureStampFrontApp, setCaptureStampFrontApp] = useState(false);
  const [briefShowOnOpen, setBriefShowOnOpen] = useState(true);
  const [briefOnThisDay, setBriefOnThisDay] = useState(true);
  const [briefRediscover, setBriefRediscover] = useState(false);
  const [rolloverMode, setRolloverMode] = useState<"off" | "ask" | "always">(
    "off",
  );
  const [rolloverLookbackDays, setRolloverLookbackDays] = useState(7);
  const [rolloverStyle, setRolloverStyle] = useState<"move" | "copy">("move");
  const [fontDraft, setFontDraft] = useState(String(fontSize));
  const [tabDraft, setTabDraft] = useState(String(tabWidth));
  const [debounceDraft, setDebounceDraft] = useState(String(saveDebounceMs));
  const [activeTab, setActiveTab] = useState<SettingsTabId>("general");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (!focusSection) return;
    if (
      focusSection === "readAloud" ||
      focusSection === "dictation" ||
      focusSection === "assist" ||
      focusSection === "profile"
    ) {
      setActiveTab("ai");
    } else if (
      focusSection === "weather" ||
      focusSection === "news" ||
      focusSection === "appearance" ||
      focusSection === "language" ||
      focusSection === "onboarding" ||
      focusSection === "editor"
    ) {
      setActiveTab("general");
    }
    const timer = window.setTimeout(() => {
      const el = document.querySelector(
        `[data-settings-section="${focusSection}"]`,
      );
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ block: "start", behavior: "smooth" });
        el.focus?.();
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [focusSection]);

  useEffect(() => {
    void getAppConfig()
      .then((c) => {
        setRunInBackgroundState(c.runInBackground);
        setGlobalQuickCaptureState(c.globalQuickCapture === true);
        setLaunchAgentRemindersState(c.launchAgentReminders === true);
        setPollMinutes(c.notificationPollMinutes || 3);
        setQuietStart(c.quietHoursStart ?? "");
        setQuietEnd(c.quietHoursEnd ?? "");
        setThemeState(c.theme);
        setThemePolicyState(c.themePolicy);
        setThemeLight(c.themeLight);
        setThemeDark(c.themeDark);
        setThemeScheduleLightAt(c.themeScheduleLightAt);
        setThemeScheduleDarkAt(c.themeScheduleDarkAt);
        setUiFontState(c.uiFont);
        setEditorFontState(c.editorFont);
        setPreviewFontState(c.previewFont);
        setAccentColorState(c.accentColor);
        setAccentDraft(c.accentColor ?? "#8eb4d8");
        setUiLocaleState(c.uiLocale);
        setSttLanguageState(c.sttLanguage);
        setSttWhisperSizeState(c.sttWhisperSize);
        setBackupEnabled(c.backupEnabled);
        setBackupFolder(c.backupFolder ?? "");
        setBackupIntervalHours(c.backupIntervalHours);
        setBackupRetain(c.backupRetain);
        setBackupLastAtMs(c.backupLastAtMs);
        setUiDensityState(c.uiDensity);
        setCustomCssPathState(c.customCssPath ?? "");
        setEditorSpellcheckState(c.editorSpellcheck !== false);
        setReleasesRepo(c.githubReleasesRepo ?? "");
        setFocusSessionLogState(c.focusSessionLog !== false);
        setFocusMarkTaskDoneState(
          normalizeFocusMarkTaskDone(c.focusMarkTaskDone),
        );
        applyAppearance({
          theme: c.theme,
          uiFont: c.uiFont,
          editorFont: c.editorFont,
          previewFont: c.previewFont,
          accentColor: c.accentColor,
          density: c.uiDensity,
        });
        void applyCustomCss(c.customCssPath);
        setFocusSoundsEnabled(c.focusSoundsEnabled !== false);
        setFocusAmbientEnabled(c.focusAmbientEnabled === true);
        setNeedleAutoAllowState(c.needleAutoAllow === true);
        setAssistActionsEnabledState(c.assistActionsEnabled === true);
      })
      .catch(() => {});
    void isPermissionGranted()
      .then(setNotifGranted)
      .catch(() => setNotifGranted(false));
    void listFocusSessions(40)
      .then(setSessions)
      .catch(() => setSessions([]));
    void getVersion()
      .then(setAppVersion)
      .catch(() => setAppVersion(null));
  }, []);

  useEffect(() => {
    let stop: (() => void) | undefined;
    void onWhisperModelProgress((msg) => setSttProgress(msg)).then((fn) => {
      stop = fn;
    });
    return () => stop?.();
  }, []);

  useEffect(() => {
    void needleStatus()
      .then(setNeedle)
      .catch(() => setNeedle(null));
    let stop: (() => void) | undefined;
    void onNeedleRuntimeProgress((msg) => setNeedleProgress(msg)).then(
      (fn) => {
        stop = fn;
      },
    );
    return () => stop?.();
  }, []);

  useEffect(() => {
    void assistStatus()
      .then((s) => {
        setAssist(s);
      })
      .catch(() => setAssist(null));
    void assistHardware()
      .then(setHardware)
      .catch(() => setHardware(null));
    void assistCatalog()
      .then(setAssistCatalogEntries)
      .catch(() => setAssistCatalogEntries([]));
    void readSettings()
      .then((s) => {
        setAssistPersistConversations(s.assistPersistConversations !== false);
        setS3Bucket(s.mediaS3Bucket ?? "");
        setS3Prefix(s.mediaS3Prefix?.trim() ? s.mediaS3Prefix : "media/");
        setS3Region(s.mediaS3Region ?? "");
        setS3UrlBase(s.mediaUrlBase ?? "");
        setInboxPathDraft(s.inboxPath?.trim() || "Inbox.md");
        setCaptureToInbox(s.captureToInbox === true);
        setInboxFileBacklink(s.inboxFileBacklink !== false);
        setCaptureStampSource(s.captureStampSource !== false);
        setCaptureStampFrontApp(s.captureStampFrontApp === true);
        setBoardCompleteToDoneState(s.boardCompleteToDone === true);
        setBriefOnThisDay(s.briefOnThisDay !== false);
        setBriefRediscover(s.briefRediscover === true);
      })
      .catch(() => setAssistPersistConversations(true));
    void loadUserRecipes()
      .then((recipes) => {
        setRecipesDraft(recipes);
        setSelectedRecipeId(recipes[0]?.id ?? null);
      })
      .catch(() => {
        setRecipesDraft([]);
        setSelectedRecipeId(null);
      });
    void getAppConfig()
      .then((c) => {
        setBriefShowOnOpen(c.briefShowOnOpen !== false);
        setRolloverMode(c.rolloverMode);
        setRolloverLookbackDays(c.rolloverLookbackDays);
        setRolloverStyle(c.rolloverStyle);
      })
      .catch(() => {
        setBriefShowOnOpen(true);
        setRolloverMode("off");
        setRolloverLookbackDays(7);
        setRolloverStyle("move");
      });
    void mediaRemoteStatus()
      .then(setS3Status)
      .catch(() => setS3Status(null));
    let stop1: (() => void) | undefined;
    let stop2: (() => void) | undefined;
    void onAssistRuntimeProgress((msg) => setAssistProgress(msg)).then(
      (fn) => {
        stop1 = fn;
      },
    );
    void onAssistModelProgress((msg) => setAssistProgress(msg)).then((fn) => {
      stop2 = fn;
    });
    return () => {
      stop1?.();
      stop2?.();
    };
  }, []);

  useEffect(() => {
    setTemplatesDraft(noteTemplates);
    setDefaultTemplateId(defaultNoteTemplateId);
    setSelectedTemplateId((prev) =>
      noteTemplates.some((t) => t.id === prev)
        ? prev
        : defaultNoteTemplateId || noteTemplates[0]?.id || "default",
    );
  }, [noteTemplates, defaultNoteTemplateId]);

  useEffect(() => {
    void readSettings()
      .then((s) => {
        setDailyTemplateId(s.dailyNoteTemplateId?.trim() || "");
        setWeeklyTemplateId(s.weeklyNoteTemplateId?.trim() || "");
        setQuickCaptureTemplateId(s.quickCaptureTemplateId?.trim() || "");
        setClippingTemplateId(s.clippingTemplateId?.trim() || "");
      })
      .catch(() => {
        /* ignore */
      });
  }, [noteTemplates]);

  useEffect(() => {
    setGitNameDraft(gitUserName);
    setGitEmailDraft(gitUserEmail);
  }, [gitUserName, gitUserEmail]);

  useEffect(() => {
    setFontDraft(String(fontSize));
    setTabDraft(String(tabWidth));
    setDebounceDraft(String(saveDebounceMs));
  }, [fontSize, tabWidth, saveDebounceMs]);

  const persistThemePolicy = async (next: {
    policy: ThemePolicy;
    themeLight: AppTheme;
    themeDark: AppTheme;
    scheduleLightAt: string;
    scheduleDarkAt: string;
  }) => {
    setThemePolicyState(next.policy);
    setThemeLight(next.themeLight);
    setThemeDark(next.themeDark);
    setThemeScheduleLightAt(next.scheduleLightAt);
    setThemeScheduleDarkAt(next.scheduleDarkAt);
    try {
      await setThemePolicy(next);
      applyResolvedAppearance({
        policy: next.policy,
        theme,
        themeLight: next.themeLight,
        themeDark: next.themeDark,
        scheduleLightAt: next.scheduleLightAt,
        scheduleDarkAt: next.scheduleDarkAt,
      });
      setOkMsg(t("settings.appearanceSaved"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const persistAppearance = async (next: {
    theme: AppTheme;
    uiFont: UiFontId;
    editorFont: EditorFontId;
    previewFont: PreviewFontId;
    accentColor: string | null;
  }) => {
    setThemeState(next.theme);
    setUiFontState(next.uiFont);
    setEditorFontState(next.editorFont);
    setPreviewFontState(next.previewFont);
    setAccentColorState(next.accentColor);
    if (next.accentColor) setAccentDraft(next.accentColor);
    applyAppearance(next);
    try {
      await setAppearance(next);
      setOkMsg(t("settings.appearanceSaved"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const changeUiLanguage = async (next: UiLocale) => {
    setError(null);
    setUiLocaleState(next);
    try {
      await setUiLocale(next);
      await changeUiLocale(next);
      setOkMsg(`${t("settings.language")}: ${UI_LOCALE_LABELS[next]}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const finishSttEnsure = async (label: string) => {
    const status = await ensureWhisperModel();
    setOkMsg(
      status.ready
        ? t("settings.dictationLanguageReady", {
            label,
            model: status.modelName,
          })
        : t("settings.dictationLanguageNotReady", { label }),
    );
  };

  const changeSttLanguage = async (next: SttLanguage) => {
    setError(null);
    setSttBusy(true);
    setSttProgress(null);
    setSttLanguageState(next);
    try {
      await setSttLanguage(next);
      await finishSttEnsure(sttLanguageLabel(next, t("common.auto")));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSttBusy(false);
      setSttProgress(null);
    }
  };

  const changeSttWhisperSize = async (next: SttWhisperSize) => {
    setError(null);
    setSttBusy(true);
    setSttProgress(null);
    setSttWhisperSizeState(next);
    try {
      await setSttWhisperSize(next);
      await finishSttEnsure(t(`settings.whisperSize.${next}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSttBusy(false);
      setSttProgress(null);
    }
  };

  const saveEditorPrefs = async () => {
    setError(null);
    try {
      await onEditorPrefsChange({
        fontSize: Number(fontDraft),
        tabWidth: Number(tabDraft),
        saveDebounceMs: Number(debounceDraft),
      });
      setOkMsg(t("settings.editorPrefsSaved"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const sectionCatalog = useMemo(
    () =>
      [
        {
          id: "appearance" as const,
          tab: "general" as const,
          title: t("settings.appearance"),
          terms: [
            t("settings.appearance"),
            t("settings.appearanceHelp"),
            ...THEME_PRESETS.map((p) => t(p.labelKey)),
            t("settings.accentColor"),
            t("settings.uiFont"),
            t("settings.editorFont"),
            t("settings.previewFont"),
            t("settings.density"),
            t("settings.customCss"),
            "theme",
            "font",
            "palette",
          ],
        },
        {
          id: "language" as const,
          tab: "general" as const,
          title: t("settings.language"),
          terms: [
            t("settings.language"),
            t("settings.languageHelp"),
            ...UI_LOCALES.map((code) => UI_LOCALE_LABELS[code]),
            "locale",
            "i18n",
          ],
        },
        {
          id: "onboarding" as const,
          tab: "general" as const,
          title: t("settings.showGettingStarted"),
          terms: [
            t("settings.showGettingStarted"),
            t("settings.showGettingStartedHelp"),
            "getting started",
            "onboarding",
            "checklist",
          ],
        },
        {
          id: "weather" as const,
          tab: "general" as const,
          title: t("weather.settingsTitle"),
          terms: [
            t("weather.settingsTitle"),
            t("weather.settingsHelp"),
            t("weather.searchPlaceholder"),
            t("weather.units"),
            "weather",
            "forecast",
            "city",
            "temperature",
          ],
        },
        {
          id: "news" as const,
          tab: "general" as const,
          title: t("news.settingsTitle"),
          terms: [
            t("news.settingsTitle"),
            t("news.enable"),
            t("news.privacy"),
            t("news.feeds"),
            t("news.starter"),
            t("news.briefHeadlines"),
            t("news.importOpml"),
            "news",
            "rss",
            "opml",
            "feeds",
            "headlines",
          ],
        },
        {
          id: "editor" as const,
          tab: "general" as const,
          title: t("settings.editor"),
          terms: [
            t("settings.editor"),
            t("settings.editorHelp"),
            t("settings.fontSize"),
            t("settings.tabWidth"),
            t("settings.saveDebounce"),
            t("settings.spellcheck"),
          ],
        },
        {
          id: "commands" as const,
          tab: "ai" as const,
          capability: "needle" as CapabilityKey,
          title: t("commands.settingsTitle"),
          terms: [
            t("commands.settingsTitle"),
            t("commands.settingsHelp"),
            t("commands.autoAllow"),
            t("commands.autoAllowHelp"),
            "needle",
            "voice command",
            "auto-allow",
          ],
        },
        {
          id: "board" as const,
          tab: "ai" as const,
          title: t("board.settingsTitle"),
          terms: [
            t("board.settingsTitle"),
            t("board.completeToDone"),
            t("board.completeToDoneHelp"),
            "board",
            "kanban",
            "trello",
          ],
        },
        {
          id: "assist" as const,
          tab: "ai" as const,
          capability: "assist" as CapabilityKey,
          title: t("assist.settingsTitle"),
          terms: [
            t("assist.settingsTitle"),
            t("assist.settingsHelp"),
            t("assist.actionsEnabled"),
            t("assist.actionsEnabledHelp"),
            "assist",
            "llama",
            "cactus",
            "web",
            "model",
            "recipe",
            "preset",
            "actions",
            t("assist.recipes"),
          ],
        },
        {
          id: "dictation" as const,
          tab: "ai" as const,
          capability: "dictation" as CapabilityKey,
          title: t("settings.dictation"),
          terms: [
            t("settings.dictation"),
            t("settings.dictationHelp"),
            t("settings.dictationLanguage"),
            t("settings.dictationModelSize"),
            "whisper",
            "stt",
            "speech",
            "tiny",
            "base",
            "small",
          ],
        },
        {
          id: "readAloud" as const,
          tab: "ai" as const,
          capability: "readAloud" as CapabilityKey,
          title: t("settings.readAloud"),
          terms: [
            t("settings.readAloud"),
            t("settings.readAloudHelp"),
            "read aloud",
            "tts",
            "text to speech",
            "voice",
            "speak",
            "sherpa",
          ],
        },
        {
          id: "profile" as const,
          tab: "ai" as const,
          title: t("profile.title"),
          terms: [
            t("profile.title"),
            t("profile.help"),
            "profile",
            "interests",
            "tone",
            "language",
            "news",
          ],
        },
        {
          id: "background" as const,
          tab: "system" as const,
          capability: [
            "tray",
            "globalShortcut",
            "backgroundAgent",
            "scheduledNotifications",
          ] as CapabilityKey[],
          title: t("settings.background"),
          terms: [
            t("settings.background"),
            t("settings.backgroundHelp"),
            t("settings.globalQuickCapture"),
            t("settings.globalQuickCaptureHelp"),
            "shortcut",
            "hotkey",
            t("settings.trayMode"),
            t("settings.launchAgent"),
            t("settings.launchAgentHelp"),
            t("settings.notifications"),
            t("settings.notificationsHelp"),
            t("settings.focusLog"),
            t("settings.focusSounds"),
            t("settings.focusAmbient"),
            t("settings.recentSessions"),
            "quiet",
            "tray",
            "chime",
            "ambient",
          ],
        },
        {
          id: "templates" as const,
          tab: "vault" as const,
          title: t("settings.noteTemplates"),
          terms: [
            t("settings.noteTemplates"),
            t("settings.noteTemplatesHelp"),
            t("settings.vaultTemplate"),
            "template",
          ],
        },
        {
          id: "git" as const,
          tab: "vault" as const,
          title: t("settings.git"),
          terms: [
            t("settings.git"),
            t("settings.gitHelp"),
            t("settings.gitUserName"),
            t("settings.gitUserEmail"),
            "author",
            "commit",
          ],
        },
        {
          id: "export" as const,
          tab: "vault" as const,
          title: t("settings.export"),
          terms: [
            t("settings.export"),
            t("settings.exportHelp"),
            t("settings.exportZip"),
            t("settings.batchExport"),
            t("settings.batchExportHelp"),
            t("settings.publishSite"),
            t("settings.publishSiteHelp"),
            "zip",
            "backup",
            "html",
            "folder",
            "tag",
            "publish",
            "static",
          ],
        },
        {
          id: "remoteMedia" as const,
          tab: "vault" as const,
          title: t("settings.remoteMedia"),
          terms: [
            t("settings.remoteMedia"),
            t("settings.remoteMediaHelp"),
            "s3",
            "aws",
            "media",
            "upload",
          ],
        },
        {
          id: "backups" as const,
          tab: "vault" as const,
          title: t("settings.backups"),
          terms: [
            t("settings.backups"),
            t("settings.backupsHelp"),
            "backup",
            "zip",
            "schedule",
          ],
        },
        {
          id: "capture" as const,
          tab: "vault" as const,
          title: t("settings.capture"),
          terms: [
            t("settings.capture"),
            t("settings.captureHelp"),
            t("settings.inboxPath"),
            t("settings.captureToInbox"),
            "inbox",
            "tray",
            "stamp",
          ],
        },
        {
          id: "vaultImport" as const,
          tab: "vault" as const,
          title: t("import.title"),
          terms: [
            t("import.title"),
            t("import.help"),
            "obsidian",
            "logseq",
            "import",
            "migrate",
          ],
        },
        {
          id: "vaultHealth" as const,
          tab: "vault" as const,
          title: t("settings.vaultHealth"),
          terms: [
            t("settings.vaultHealth"),
            t("settings.vaultHealthHelp"),
            "wiki",
            "orphan",
            "daily",
            "health",
          ],
        },
        {
          id: "updates" as const,
          tab: "system" as const,
          title: t("settings.updates"),
          terms: [
            t("settings.updates"),
            t("settings.updatesHelp"),
            "github",
            "release",
            "version",
          ],
        },
      ] satisfies {
        id: SettingsSectionId;
        tab: SettingsTabId;
        title: string;
        terms: string[];
        capability?: CapabilityKey | CapabilityKey[];
      }[],
    [t, i18n.language],
  );

  const query = searchQuery.trim().toLowerCase();
  const searching = query.length > 0;
  // Re-read when capabilities load (#137).
  const caps = getCapabilities();

  const sectionCapable = (section: {
    capability?: CapabilityKey | CapabilityKey[];
  }) => {
    if (!section.capability) return true;
    const keys = Array.isArray(section.capability)
      ? section.capability
      : [section.capability];
    return keys.some((k) => hasCapability(k));
  };

  const visibleSectionIds = useMemo(() => {
    const ids = new Set<SettingsSectionId>();
    for (const section of sectionCatalog) {
      if (!sectionCapable(section)) continue;
      if (searching) {
        const haystack = section.terms.join(" ").toLowerCase();
        if (
          haystack.includes(query) ||
          section.title.toLowerCase().includes(query)
        ) {
          ids.add(section.id);
        }
      } else if (section.tab === activeTab) {
        ids.add(section.id);
      }
    }
    return ids;
  }, [sectionCatalog, searching, query, activeTab, caps]);

  const tabMatchCounts = useMemo(() => {
    const counts: Record<SettingsTabId, number> = {
      general: 0,
      ai: 0,
      system: 0,
      vault: 0,
    };
    if (!searching) return counts;
    for (const section of sectionCatalog) {
      if (visibleSectionIds.has(section.id)) counts[section.tab] += 1;
    }
    return counts;
  }, [sectionCatalog, searching, visibleSectionIds]);

  const show = (id: SettingsSectionId) => visibleSectionIds.has(id);

  const sectionTabLabel = (id: SettingsSectionId) => {
    const section = sectionCatalog.find((s) => s.id === id);
    if (!section) return null;
    const tab = SETTINGS_TABS.find((x) => x.id === section.tab);
    return tab ? t(tab.labelKey) : null;
  };

  const applyHealthReport = (report: VaultHealthReport) => {
    setHealthReport(report);
    const n = countIssues(report).total;
    setOkMsg(
      n === 0
        ? t("settings.vaultHealthClean")
        : t("settings.vaultHealthIssues", { count: n }),
    );
  };

  const refreshHealth = async () => {
    if (onNotesRefresh) await onNotesRefresh();
    // Always re-list from the vault so creates/trashes are visible.
    const report = await runVaultHealthCheck(undefined, { vaultPath });
    applyHealthReport(report);
  };

  const noteExists = async (path: string) => {
    const norm = path.replace(/\\/g, "/").toLowerCase();
    const list = await localVault.listNotes().catch(() => notes);
    return list.some((n) => n.path.replace(/\\/g, "/").toLowerCase() === norm);
  };

  const createStubForIssue = async (issue: VaultHealthIssue) => {
    const target = issue.target?.trim() || issue.detail.replace(/^\[\[|\]\]$/g, "");
    if (!target) return;
    const path = wikiTargetToPath(target);
    const ok = await confirm(
      t("settings.vaultHealthCreateStubConfirm", { path }),
      {
        title: t("settings.vaultHealthCreateStub"),
        confirmLabel: t("settings.vaultHealthCreateStub"),
      },
    );
    if (!ok) return;
    setHealthBusy(true);
    setError(null);
    try {
      if (!(await noteExists(path))) {
        await localVault.createNote(path, defaultNoteTemplateId || undefined);
      }
      await refreshHealth();
      setOkMsg(t("settings.vaultHealthStubCreated", { path }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setHealthBusy(false);
    }
  };

  const fixAllStubs = async () => {
    if (!healthReport) return;
    const unique = uniqueBrokenWikiTargets(healthReport.brokenWiki);
    if (unique.length === 0) return;
    const paths = unique.map((issue) =>
      wikiTargetToPath(
        issue.target?.trim() || issue.detail.replace(/^\[\[|\]\]$/g, ""),
      ),
    );
    const missing: string[] = [];
    for (const p of paths) {
      if (!(await noteExists(p))) missing.push(p);
    }
    if (missing.length === 0) {
      setOkMsg(t("settings.vaultHealthStubsAlreadyExist"));
      return;
    }
    const ok = await confirm(
      t("settings.vaultHealthFixAllStubsConfirm", {
        count: missing.length,
        list: missing.slice(0, 20).join("\n"),
      }),
      {
        title: t("settings.vaultHealthFixAllStubs"),
        confirmLabel: t("settings.vaultHealthFixAllStubs"),
      },
    );
    if (!ok) return;
    setHealthBusy(true);
    setError(null);
    try {
      let created = 0;
      for (const path of missing) {
        if (await noteExists(path)) continue;
        await localVault.createNote(path, defaultNoteTemplateId || undefined);
        created += 1;
      }
      await refreshHealth();
      setOkMsg(t("settings.vaultHealthStubsCreated", { count: created }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setHealthBusy(false);
    }
  };

  const trashOrphanMedia = async (mediaPath: string) => {
    const ok = await confirm(
      t("settings.vaultHealthTrashMediaConfirm", { path: mediaPath }),
      {
        title: t("settings.vaultHealthTrashMedia"),
        danger: true,
        confirmLabel: t("common.trash"),
      },
    );
    if (!ok) return;
    setHealthBusy(true);
    setError(null);
    try {
      await trashPath(mediaPath);
      await refreshHealth();
      setOkMsg(t("settings.vaultHealthMediaTrashed", { path: mediaPath }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setHealthBusy(false);
    }
  };

  const trashDailyExtras = async (issue: VaultHealthIssue) => {
    const paths = (issue.paths ?? []).map((p) => p.replace(/\\/g, "/"));
    if (paths.length < 2) return;
    const keep = paths[0]!;
    const extras = paths.slice(1);
    const ok = await confirm(
      t("settings.vaultHealthTrashExtrasConfirm", {
        keep,
        list: extras.join("\n"),
        count: extras.length,
      }),
      {
        title: t("settings.vaultHealthTrashExtras"),
        danger: true,
        confirmLabel: t("common.trash"),
      },
    );
    if (!ok) return;
    setHealthBusy(true);
    setError(null);
    try {
      for (const path of extras) {
        await localVault.deleteNote(path);
      }
      await refreshHealth();
      setOkMsg(
        t("settings.vaultHealthExtrasTrashed", {
          count: extras.length,
          keep,
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setHealthBusy(false);
    }
  };

  const fixBrokenAnchors = async () => {
    if (!healthReport) return;
    const anchors = healthReport.issues.filter(
      (i) => i.kind === "broken_anchor" && i.notePath && i.target && i.heading,
    );
    if (anchors.length === 0) return;
    const ok = await confirm(
      t("settings.vaultHealthFixAnchorsConfirm", { count: anchors.length }),
      {
        title: t("settings.vaultHealthFixAnchors"),
        confirmLabel: t("settings.vaultHealthFixAnchors"),
      },
    );
    if (!ok) return;
    setHealthBusy(true);
    setError(null);
    try {
      const byNote = new Map<string, Array<{ target: string; heading: string }>>();
      for (const a of anchors) {
        const path = a.notePath!;
        const list = byNote.get(path) ?? [];
        list.push({ target: a.target!, heading: a.heading! });
        byNote.set(path, list);
      }
      for (const [path, broken] of byNote) {
        const prev = await localVault.readNote(path);
        const next = stripBrokenAnchorsInBody(prev, broken);
        if (next !== prev) {
          const { writeNoteWithSnapshot } = await import("../vault/api");
          await writeNoteWithSnapshot(path, next);
        }
      }
      await refreshHealth();
      setOkMsg(t("settings.vaultHealthAnchorsFixed", { count: anchors.length }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setHealthBusy(false);
    }
  };

  const pruneStaleMeta = async () => {
    if (!healthReport) return;
    const stale = healthReport.issues.filter((i) => i.kind === "stale_meta");
    if (stale.length === 0) return;
    const ok = await confirm(
      t("settings.vaultHealthPruneMetaConfirm", { count: stale.length }),
      {
        title: t("settings.vaultHealthPruneMeta"),
        danger: true,
        confirmLabel: t("settings.vaultHealthPruneMeta"),
      },
    );
    if (!ok) return;
    setHealthBusy(true);
    setError(null);
    try {
      const notePaths = notes.map((n) => n.path);
      let removed = await pruneStaleSrsEntries(notePaths);
      for (const issue of stale) {
        const meta = issue.metaPath?.replace(/\\/g, "/");
        if (!meta) continue;
        if (meta.includes("srs.json")) continue;
        if (meta.includes("/boards/")) continue;
        try {
          await trashPath(meta);
          removed += 1;
        } catch {
          /* board refs / missing */
        }
      }
      await refreshHealth();
      setOkMsg(t("settings.vaultHealthMetaPruned", { count: removed }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setHealthBusy(false);
    }
  };

  const copyHealthReport = async () => {
    if (!healthReport) return;
    const md = formatHealthReportMarkdown(healthReport);
    try {
      await navigator.clipboard.writeText(md);
      setOkMsg(t("settings.vaultHealthReportCopied"));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="editor-pane sync-pane settings-pane">
      {dialog}
      {importWizardOpen && (
        <ImportWizard
          onClose={() => setImportWizardOpen(false)}
          onImported={async () => {
            if (onNotesRefresh) await onNotesRefresh();
            setOkMsg(t("import.refreshDone"));
          }}
        />
      )}
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">{t("settings.title")}</div>
        </div>
        <div className="editor-toolbar-right">
          <IconBtn
            icon={ArrowLeft} flipInRtl
            title={t("common.back")}
            onClick={onClose}
          />
        </div>
      </div>

      <div className="settings-chrome">
        <label className="settings-search">
          <Search size={14} strokeWidth={1.75} aria-hidden />
          <input
            className="field"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("settings.searchPlaceholder")}
            aria-label={t("settings.searchPlaceholder")}
          />
        </label>
        <div
          className="settings-tabs"
          role="tablist"
          aria-label={t("settings.title")}
        >
          {SETTINGS_TABS.map((tab, tabIndex) => {
            const count = tabMatchCounts[tab.id];
            const selected = !searching && activeTab === tab.id;
            const tabbable = searching ? tabIndex === 0 : selected;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`settings-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls="settings-tabpanel"
                tabIndex={tabbable ? 0 : -1}
                className={`btn settings-tab${selected ? " btn-primary" : ""}`}
                onKeyDown={(e) => {
                  // WAI-ARIA tabs: arrows/Home/End move and activate (#70).
                  const next = tabKeyIndex(
                    SETTINGS_TABS.length,
                    tabIndex,
                    e.key,
                    document.documentElement.dir === "rtl",
                  );
                  if (next == null) return;
                  e.preventDefault();
                  const target = SETTINGS_TABS[next];
                  setActiveTab(target.id);
                  if (searching) setSearchQuery("");
                  document.getElementById(`settings-tab-${target.id}`)?.focus();
                }}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (searching) setSearchQuery("");
                }}
              >
                {t(tab.labelKey)}
                {searching && count > 0 ? (
                  <span className="settings-tab-count">{count}</span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <div
        className="sync-body"
        id="settings-tabpanel"
        role="tabpanel"
        aria-labelledby={searching ? undefined : `settings-tab-${activeTab}`}
        aria-label={searching ? t("settings.searchPlaceholder") : undefined}
      >
        {searching && visibleSectionIds.size === 0 && (
          <p className="sync-help muted">{t("settings.searchNoResults")}</p>
        )}

        <SettingsCtxProvider
          value={{
        absVaultPath,
        accentColor,
        accentDraft,
        appVersion,
        applyAppearance,
        applyCustomCss,
        applyHealthReport,
        assist,
        assistActionsEnabled,
        assistBusy,
        assistCatalog,
        assistCatalogEntries,
        assistPersistConversations,
        assistProgress,
        assistSetPrefs,
        assistStatus,
        backupBusy,
        backupEnabled,
        backupFolder,
        backupIntervalHours,
        backupLastAtMs,
        backupRetain,
        batchBusy,
        batchExportHtmlZip,
        batchFolder,
        batchMode,
        batchTag,
        boardCompleteToDone,
        briefShowOnOpen,
        briefOnThisDay,
        briefRediscover,
        rolloverMode,
        setRolloverMode,
        rolloverLookbackDays,
        setRolloverLookbackDays,
        rolloverStyle,
        setRolloverStyle,
        setRolloverPrefs,
        builtinRecipes,
        cancelModelDownload,
        captureStampFrontApp,
        captureStampSource,
        captureToInbox,
        changeSttLanguage,
        changeSttWhisperSize,
        changeUiLanguage,
        checkGithubRelease,
        compareSemver,
        confirm,
        createStubForIssue,
        customCssPath,
        debounceDraft,
        dailyTemplateId,
        defaultTemplateId,
        clippingTemplateId,
        editorFont,
        editorSpellcheck,
        ensureAssistCactus,
        ensureAssistLlama,
        ensureNeedleRuntime,
        ensureNotificationPermission,
        exportBusy,
        exportVaultZip,
        fixAllStubs,
        focusAmbientEnabled,
        focusMarkTaskDone,
        focusSessionLog,
        focusSoundsEnabled,
        folders,
        fontDraft,
        fontSize,
        formatModelSize,
        getAppConfig,
        gitEmailDraft,
        gitNameDraft,
        hardware,
        i18n,
        healthBusy,
        healthReport,
        inboxFileBacklink,
        inboxPathDraft,
        launchAgentReminders,
        mediaRemoteStatus,
        needle,
        needleAutoAllow,
        needleBusy,
        needleProgress,
        newUserRecipeId,
        notes,
        notifGranted,
        onAssistRecipesChange,
        onGitIdentityChange,
        onNoteTemplatesChange,
        onOpenNote,
        onSpellcheckChange,
        open,
        parseRecipesImport,
        patchSettings,
        persistAppearance,
        pickFolderPath,
        pickOpenPath,
        pickSavePath,
        pollMinutes,
        previewFont,
        publishBusy,
        publishStaticSite,
        quietEnd,
        quietStart,
        readTextFile,
        recipesBusy,
        recipesDraft,
        releasesRepo,
        resolveBatchNotes,
        revealPath,
        globalQuickCapture,
        runInBackground,
        runVaultBackup,
        runVaultHealthCheck,
        s3Bucket,
        s3Busy,
        s3Prefix,
        s3Region,
        s3Status,
        s3UrlBase,
        saveEditorPrefs,
        saveUserRecipes,
        searching,
        sessions,
        sectionTabLabel,
        selectedRecipeId,
        selectedTemplateId,
        setAccentDraft,
        setAssist,
        setAssistActionsEnabled,
        setAssistActionsEnabledState,
        setAssistBusy,
        setAssistCatalogEntries,
        setAssistPersistConversations,
        setAssistProgress,
        setBackupBusy,
        setBackupEnabled,
        setBackupFolder,
        setBackupIntervalHours,
        setBackupLastAtMs,
        setBackupPrefs,
        setBackupRetain,
        setBatchBusy,
        setBatchFolder,
        setBatchMode,
        setBatchTag,
        setBoardCompleteToDoneState,
        setBriefPrefs,
        setBriefShowOnOpen,
        setBriefOnThisDay,
        setBriefRediscover,
        setCaptureStampFrontApp,
        setCaptureStampSource,
        setCaptureToInbox,
        setClippingTemplateId,
        setCustomCssPath,
        setCustomCssPathState,
        setDailyTemplateId,
        setDebounceDraft,
        setDefaultTemplateId,
        setEditorSpellcheck,
        setEditorSpellcheckState,
        setError,
        setExportBusy,
        setFocusAmbientEnabled,
        setFocusMarkTaskDone,
        setFocusMarkTaskDoneState,
        setFocusSessionLog,
        setFocusSessionLogState,
        setFocusSoundPrefs,
        setFocusSoundsEnabled,
        setFontDraft,
        setGitEmailDraft,
        setGitNameDraft,
        setGithubReleasesRepo,
        setHealthBusy,
        setImportWizardOpen,
        setInboxFileBacklink,
        setInboxPathDraft,
        setLaunchAgentReminders,
        setLaunchAgentRemindersState,
        setNeedle,
        setNeedleAutoAllow,
        setNeedleAutoAllowState,
        setNeedleBusy,
        setNeedleProgress,
        setNotifGranted,
        setNotificationPrefs,
        setOkMsg,
        setPollMinutes,
        setPublishBusy,
        setQuickCaptureTemplateId,
        setQuietEnd,
        setQuietStart,
        setRecipesBusy,
        setRecipesDraft,
        setReleasesRepo,
        setGlobalQuickCapture,
        setGlobalQuickCaptureState,
        setRunInBackground,
        setRunInBackgroundState,
        setS3Bucket,
        setS3Busy,
        setS3Prefix,
        setS3Region,
        setS3Status,
        setS3UrlBase,
        setSelectedRecipeId,
        setSelectedTemplateId,
        setTabDraft,
        setTemplatesDraft,
        setWeeklyTemplateId,
        setUiDensity,
        setUiDensityState,
        setUpdateBusy,
        setUpdateInfo,
        show,
        sttBusy,
        sttLanguage,
        sttLanguageLabel,
        sttProgress,
        sttWhisperSize,
        t,
        tabDraft,
        templatesDraft,
        quickCaptureTemplateId,
        weeklyTemplateId,
        theme,
        themePolicy,
        themeLight,
        themeDark,
        themeScheduleLightAt,
        themeScheduleDarkAt,
        setThemePolicyState,
        persistThemePolicy,
        trashDailyExtras,
        fixBrokenAnchors,
        pruneStaleMeta,
        copyHealthReport,
        trashOrphanMedia,
        uiDensity,
        uiFont,
        uiLocale,
        updateBusy,
        updateInfo,
        vaultIndex,
        vaultPath,
        writeTextFile,
          }}
        >
          <GeneralTab />
          <AiTab />
          <SystemTab />
          <VaultTab />
        </SettingsCtxProvider>

        {okMsg && <div className="sync-ok">{okMsg}</div>}
        {error && <div className="sync-error">{error}</div>}

        <p className="sync-help muted" style={{ marginTop: "1.25rem" }}>
          {t("settings.appVersion", {
            version: appVersion ?? "1.0.0",
          })}
        </p>
      </div>
    </div>
  );
}
