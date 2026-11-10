import { getVersion } from "@tauri-apps/api/app";
import { ProfileSection } from "../profile/ProfileSection";
import { HfModelsSection } from "../assist/HfModelsSection";
import { cancelModelDownload } from "./downloads";
import { tabKeyIndex } from "../ui/tabKeys";
import { pickFolderPath, pickOpenPath, pickSavePath } from "./pickFile";
import { open } from "@tauri-apps/plugin-dialog";
import { isPermissionGranted } from "@tauri-apps/plugin-notification";
import { ArrowLeft, Search } from "lucide-react";
import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import { useTranslation } from "react-i18next";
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
  type BatchExportScope,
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
import {
  DEFAULT_NOTE_TEMPLATE,
  type MediaRemoteStatus,
  type NoteEntry,
  type NoteTemplateEntry,
} from "../vault/types";
import { ImportWizard } from "../import";
import {
  runVaultHealthCheck,
  uniqueBrokenWikiTargets,
  type VaultHealthIssue,
  type VaultHealthReport,
} from "../vault/vaultHealth";
import {
  EDITOR_FONTS,
  PREVIEW_FONTS,
  THEME_PRESETS,
  UI_FONTS,
  type AppTheme,
  type EditorFontId,
  type PreviewFontId,
  type UiFontId,
} from "./appearance";
import {
  applyAppearance,
  checkGithubRelease,
  getAppConfig,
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
  setGithubReleasesRepo,
  setLaunchAgentReminders,
  setNotificationPrefs,
  setRunInBackground,
  setSttLanguage,
  setSttWhisperSize,
  setUiDensity,
  setUiLocale,
  STT_LANGUAGES,
  STT_WHISPER_SIZES,
  writeTextFile,
  type FocusSessionEntry,
  type GithubReleaseInfo,
  type SttLanguage,
  type SttWhisperSize,
} from "./config";
import { applyCustomCss } from "./customCss";
import { BookmarkletLink } from "../clip/BookmarkletLink";
import { compareSemver } from "./changelog";
type SettingsTabId = "general" | "ai" | "system" | "vault";

function sttLanguageLabel(lang: SttLanguage, autoLabel: string): string {
  if (lang === "auto") return autoLabel;
  if (lang === "zh") return UI_LOCALE_LABELS["zh-Hans"];
  return UI_LOCALE_LABELS[lang as UiLocale] ?? lang;
}

type SettingsSectionId =
  | "appearance"
  | "language"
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
  | "capture";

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
  onOpenNote?: (path: string) => void;
  onSpellcheckChange?: (enabled: boolean) => void;
  notes?: NoteEntry[];
  folders?: string[];
  vaultIndex?: VaultIndex;
  vaultPath?: string;
  /** Refresh sidebar note list after doctor creates/trashes files. */
  onNotesRefresh?: () => void | Promise<void>;
};

const SETTINGS_TABS: { id: SettingsTabId; labelKey: string }[] = [
  { id: "general", labelKey: "settings.tabGeneral" },
  { id: "ai", labelKey: "settings.tabAi" },
  { id: "system", labelKey: "settings.tabSystem" },
  { id: "vault", labelKey: "settings.tabVault" },
];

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
  const [gitNameDraft, setGitNameDraft] = useState(gitUserName);
  const [gitEmailDraft, setGitEmailDraft] = useState(gitUserEmail);
  const [sessions, setSessions] = useState<FocusSessionEntry[]>([]);
  const [runInBackground, setRunInBackgroundState] = useState(true);
  const [launchAgentReminders, setLaunchAgentRemindersState] = useState(false);
  const [pollMinutes, setPollMinutes] = useState(3);
  const [quietStart, setQuietStart] = useState("");
  const [quietEnd, setQuietEnd] = useState("");
  const [notifGranted, setNotifGranted] = useState<boolean | null>(null);
  const [theme, setThemeState] = useState<AppTheme>("dark");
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
  const [fontDraft, setFontDraft] = useState(String(fontSize));
  const [tabDraft, setTabDraft] = useState(String(tabWidth));
  const [debounceDraft, setDebounceDraft] = useState(String(saveDebounceMs));
  const [activeTab, setActiveTab] = useState<SettingsTabId>("general");
  const [searchQuery, setSearchQuery] = useState("");
  const [ttsSidecarPresent, setTtsSidecarPresent] = useState<boolean | null>(
    null,
  );
  const [ttsVoiceCount, setTtsVoiceCount] = useState(0);

  useEffect(() => {
    if (!focusSection) return;
    if (
      focusSection === "readAloud" ||
      focusSection === "dictation" ||
      focusSection === "assist" ||
      focusSection === "profile"
    ) {
      setActiveTab("ai");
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
    void import("../tts/api")
      .then(({ ttsStatus }) => ttsStatus())
      .then((s) => {
        setTtsSidecarPresent(s.sidecarPresent);
        setTtsVoiceCount(s.voices.filter((v) => v.installed).length);
      })
      .catch(() => {
        setTtsSidecarPresent(false);
        setTtsVoiceCount(0);
      });
  }, []);

  useEffect(() => {
    void getAppConfig()
      .then((c) => {
        setRunInBackgroundState(c.runInBackground);
        setLaunchAgentRemindersState(c.launchAgentReminders === true);
        setPollMinutes(c.notificationPollMinutes || 3);
        setQuietStart(c.quietHoursStart ?? "");
        setQuietEnd(c.quietHoursEnd ?? "");
        setThemeState(c.theme);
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
      .then((c) => setBriefShowOnOpen(c.briefShowOnOpen !== false))
      .catch(() => setBriefShowOnOpen(true));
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
    setGitNameDraft(gitUserName);
    setGitEmailDraft(gitUserEmail);
  }, [gitUserName, gitUserEmail]);

  useEffect(() => {
    setFontDraft(String(fontSize));
    setTabDraft(String(tabWidth));
    setDebounceDraft(String(saveDebounceMs));
  }, [fontSize, tabWidth, saveDebounceMs]);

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
            t("settings.themeDark"),
            t("settings.themeLight"),
            t("settings.themeMidnight"),
            t("settings.themeForest"),
            t("settings.themeChalk"),
            t("settings.themeContrast"),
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
          id: "profile" as const,
          tab: "ai" as const,
          title: t("profile.title"),
          terms: [t("profile.title"), t("profile.help"), "profile", "interests", "tone", "language", "news"],
        },
        {
          id: "assist" as const,
          tab: "ai" as const,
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
          id: "background" as const,
          tab: "system" as const,
          title: t("settings.background"),
          terms: [
            t("settings.background"),
            t("settings.backgroundHelp"),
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
      }[],
    [t, i18n.language],
  );

  const query = searchQuery.trim().toLowerCase();
  const searching = query.length > 0;

  const visibleSectionIds = useMemo(() => {
    const ids = new Set<SettingsSectionId>();
    for (const section of sectionCatalog) {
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
  }, [sectionCatalog, searching, query, activeTab]);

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
    const n =
      report.brokenWiki.length +
      report.orphanMedia.length +
      report.duplicateDaily.length;
    setOkMsg(
      n === 0
        ? t("settings.vaultHealthClean")
        : t("settings.vaultHealthIssues", { count: n }),
    );
  };

  const refreshHealth = async () => {
    if (onNotesRefresh) await onNotesRefresh();
    // Always re-list from the vault so creates/trashes are visible.
    const report = await runVaultHealthCheck();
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

        {show("appearance") && (
        <section className="sync-card" data-settings-section="appearance">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("appearance")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.appearance")}</div>
          <p className="sync-help muted">{t("settings.appearanceHelp")}</p>
          <div className="theme-preset-grid" role="listbox" aria-label={t("settings.themePresets")}>
            {THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                role="option"
                aria-selected={theme === preset.id}
                className={`theme-preset-chip${theme === preset.id ? " active" : ""}`}
                onClick={() =>
                  void persistAppearance({
                    theme: preset.id,
                    uiFont,
                    editorFont,
                    previewFont,
                    accentColor,
                  })
                }
              >
                <span
                  className="theme-preset-swatch"
                  style={
                    {
                      "--swatch-a": preset.swatch[0],
                      "--swatch-b": preset.swatch[1],
                    } as CSSProperties
                  }
                  aria-hidden
                />
                <span>{t(preset.labelKey)}</span>
              </button>
            ))}
          </div>

          <div className="insight-chart-title" style={{ marginTop: "0.85rem" }}>
            {t("settings.accentColor")}
          </div>
          <p className="sync-help muted">{t("settings.accentColorHelp")}</p>
          <div className="sync-row" style={{ flexWrap: "wrap", gap: "0.45rem" }}>
            <input
              type="color"
              className="settings-accent-swatch"
              value={accentDraft}
              aria-label={t("settings.accentColor")}
              onChange={(e) => {
                const hex = e.target.value;
                setAccentDraft(hex);
                void persistAppearance({
                  theme,
                  uiFont,
                  editorFont,
                  previewFont,
                  accentColor: hex,
                });
              }}
            />
            <input
              className="field mono"
              style={{ maxWidth: "7.5rem" }}
              value={accentDraft}
              spellCheck={false}
              onChange={(e) => setAccentDraft(e.target.value)}
              onBlur={() => {
                const next = accentDraft.trim();
                if (!next) return;
                void persistAppearance({
                  theme,
                  uiFont,
                  editorFont,
                  previewFont,
                  accentColor: next.startsWith("#") ? next : `#${next}`,
                });
              }}
              aria-label={t("settings.accentHex")}
            />
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!accentColor}
              onClick={() =>
                void persistAppearance({
                  theme,
                  uiFont,
                  editorFont,
                  previewFont,
                  accentColor: null,
                })
              }
            >
              {t("settings.accentReset")}
            </button>
          </div>

          <div className="insight-chart-title" style={{ marginTop: "0.85rem" }}>
            {t("settings.fonts")}
          </div>
          <p className="sync-help muted">{t("settings.fontsHelp")}</p>
          <div className="sync-row" style={{ marginTop: "0.45rem", gap: "0.65rem" }}>
            <label className="meta-field" style={{ flex: 1 }}>
              <span className="meta-label">{t("settings.uiFont")}</span>
              <select
                className="field"
                value={uiFont}
                onChange={(e) =>
                  void persistAppearance({
                    theme,
                    uiFont: e.target.value as UiFontId,
                    editorFont,
                    previewFont,
                    accentColor,
                  })
                }
                aria-label={t("settings.uiFont")}
              >
                {UI_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {t(f.labelKey)}
                  </option>
                ))}
              </select>
            </label>
            <label className="meta-field" style={{ flex: 1 }}>
              <span className="meta-label">{t("settings.editorFont")}</span>
              <select
                className="field"
                value={editorFont}
                onChange={(e) =>
                  void persistAppearance({
                    theme,
                    uiFont,
                    editorFont: e.target.value as EditorFontId,
                    previewFont,
                    accentColor,
                  })
                }
                aria-label={t("settings.editorFont")}
              >
                {EDITOR_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {t(f.labelKey)}
                  </option>
                ))}
              </select>
            </label>
            <label className="meta-field" style={{ flex: 1 }}>
              <span className="meta-label">{t("settings.previewFont")}</span>
              <select
                className="field"
                value={previewFont}
                onChange={(e) =>
                  void persistAppearance({
                    theme,
                    uiFont,
                    editorFont,
                    previewFont: e.target.value as PreviewFontId,
                    accentColor,
                  })
                }
                aria-label={t("settings.previewFont")}
              >
                {PREVIEW_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {t(f.labelKey)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="insight-chart-title" style={{ marginTop: "0.85rem" }}>
            {t("settings.density")}
          </div>
          <p className="sync-help muted">{t("settings.densityHelp")}</p>
          <div className="sync-row" style={{ gap: "0.4rem", flexWrap: "wrap" }}>
            {(
              [
                ["comfortable", "settings.densityComfortable"],
                ["compact", "settings.densityCompact"],
              ] as const
            ).map(([id, labelKey]) => (
              <button
                key={id}
                type="button"
                className={`btn ${uiDensity === id ? "btn-primary" : ""}`}
                aria-pressed={uiDensity === id}
                onClick={() => {
                  setUiDensityState(id);
                  applyAppearance({
                    theme,
                    uiFont,
                    editorFont,
                    previewFont,
                    accentColor,
                    density: id,
                  });
                  void setUiDensity(id)
                    .then(() => setOkMsg(t("settings.densitySaved")))
                    .catch((err) =>
                      setError(err instanceof Error ? err.message : String(err)),
                    );
                }}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>

          <div className="insight-chart-title" style={{ marginTop: "0.85rem" }}>
            {t("settings.customCss")}
          </div>
          <p className="sync-help muted">{t("settings.customCssHelp")}</p>
          <div className="sync-row" style={{ gap: "0.4rem", flexWrap: "wrap" }}>
            <input
              className="field mono"
              style={{ flex: 1, minWidth: "12rem" }}
              value={customCssPath}
              onChange={(e) => setCustomCssPathState(e.target.value)}
              placeholder="/path/to/theme.css"
              spellCheck={false}
            />
            <button
              type="button"
              className="btn"
              onClick={() => {
                void (async () => {
                  const picked = await open({
                    multiple: false,
                    filters: [{ name: "CSS", extensions: ["css"] }],
                  });
                  if (!picked || Array.isArray(picked)) return;
                  setCustomCssPathState(picked);
                })();
              }}
            >
              {t("settings.customCssPick")}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const path = customCssPath.trim() || null;
                void setCustomCssPath(path)
                  .then(() => applyCustomCss(path))
                  .then(() => setOkMsg(t("settings.customCssSaved")))
                  .catch((err) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            >
              {t("common.save")}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setCustomCssPathState("");
                void setCustomCssPath(null)
                  .then(() => applyCustomCss(null))
                  .then(() => setOkMsg(t("settings.customCssCleared")))
                  .catch((err) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            >
              {t("settings.customCssClear")}
            </button>
          </div>
        </section>
        )}

        {show("language") && (
        <section className="sync-card" data-settings-section="language">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("language")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.language")}</div>
          <p className="sync-help muted">{t("settings.languageHelp")}</p>
          <div className="sync-row" style={{ flexWrap: "wrap", gap: "0.4rem" }}>
            {UI_LOCALES.map((code) => (
              <button
                key={code}
                type="button"
                className={`btn ${
                  (uiLocale === code || i18n.language === code) ? "btn-primary" : ""
                }`}
                aria-pressed={uiLocale === code}
                onClick={() => void changeUiLanguage(code)}
              >
                {UI_LOCALE_LABELS[code]}
              </button>
            ))}
          </div>
        </section>
        )}

        {show("commands") && (
        <section className="sync-card" data-settings-section="commands">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("commands")}
            </div>
          )}
          <div className="insight-chart-title">{t("commands.settingsTitle")}</div>
          <p className="sync-help muted">{t("commands.settingsHelp")}</p>
          <p className="sync-help muted">
            {needle?.ready
              ? t("commands.runtimeReady")
              : t("commands.runtimeMissing")}
          </p>
          <div className="sync-row">
            <button
              type="button"
              className="btn"
              disabled={needleBusy}
              onClick={() => {
                setNeedleBusy(true);
                setNeedleProgress(null);
                void ensureNeedleRuntime()
                  .then((s) => {
                    setNeedle(s);
                    setOkMsg(
                      s.ready
                        ? t("commands.runtimeReady")
                        : t("commands.runtimeMissing"),
                    );
                  })
                  .catch((e) =>
                    setError(e instanceof Error ? e.message : String(e)),
                  )
                  .finally(() => {
                    setNeedleBusy(false);
                    setNeedleProgress(null);
                  });
              }}
            >
              {needleBusy
                ? t("commands.installing")
                : t("commands.downloadRuntime")}
            </button>
          </div>
          {needleProgress && (
            <p className="sync-help muted" style={{ marginTop: "0.5rem" }}>
              {needleProgress}
            </p>
          )}
          <label className="sync-check" style={{ marginTop: "0.75rem" }}>
            <input
              type="checkbox"
              checked={needleAutoAllow}
              onChange={(e) => {
                const on = e.target.checked;
                setNeedleAutoAllowState(on);
                void setNeedleAutoAllow(on).catch((err) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }}
            />
            <span>
              {t("commands.autoAllow")}
              <span className="muted" style={{ display: "block", marginTop: "0.2rem" }}>
                {t("commands.autoAllowHelp")}
              </span>
            </span>
          </label>
        </section>
        )}

        {show("board") && (
        <section className="sync-card" data-settings-section="board">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("board")}
            </div>
          )}
          <div className="insight-chart-title">{t("board.settingsTitle")}</div>
          <p className="sync-help muted">{t("board.settingsHelp")}</p>
          <label className="sync-check">
            <input
              type="checkbox"
              checked={boardCompleteToDone}
              onChange={(e) => {
                const on = e.target.checked;
                setBoardCompleteToDoneState(on);
                void patchSettings({ boardCompleteToDone: on })
                  .catch((err) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            />
            <span>
              {t("board.completeToDone")}
              <span className="muted" style={{ display: "block", marginTop: "0.2rem" }}>
                {t("board.completeToDoneHelp")}
              </span>
            </span>
          </label>
        </section>
        )}

        {show("profile") && (
        <section className="sync-card" data-settings-section="profile">
          <ProfileSection confirm={confirm} onError={setError} onOk={setOkMsg} />
        </section>
        )}

        {show("assist") && (
        <section className="sync-card" data-settings-section="assist">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("assist")}
            </div>
          )}
          <div className="insight-chart-title">{t("assist.settingsTitle")}</div>
          <p className="sync-help muted">{t("assist.settingsHelp")}</p>
          <p className="sync-help muted">
            {assist?.cactusReady
              ? t("assist.cactusReady")
              : t("assist.cactusMissing")}
          </p>
          <p className="sync-help muted">
            {t("assist.backendBadge", {
              backend: assist?.backend ?? "cactus",
              model: (assist?.modelId ?? "LiquidAI/LFM2-VL-450M")
                .split("/")
                .pop(),
            })}
          </p>
          <label className="meta-field" style={{ display: "block", marginTop: "0.55rem" }}>
            <span className="meta-label">{t("assist.catalogCactus")}</span>
            <select
              className="field"
              value={assist?.cactusModelId ?? "LiquidAI/LFM2-VL-450M"}
              disabled={assistBusy}
              onChange={(e) => {
                const modelId = e.target.value;
                setAssistBusy(true);
                setAssistProgress(null);
                setError(null);
                void (async () => {
                  try {
                    let s = await assistSetPrefs({
                      modelId,
                      backend: "cactus",
                    });
                    setAssist(s);
                    if (!s.cactusReady) {
                      s = await ensureAssistCactus();
                      setAssist(s);
                    }
                    setOkMsg(
                      s.cactusReady
                        ? t("assist.cactusReady")
                        : t("assist.cactusMissing"),
                    );
                  } catch (err) {
                    setError(
                      err instanceof Error ? err.message : String(err),
                    );
                  } finally {
                    setAssistBusy(false);
                    setAssistProgress(null);
                  }
                })();
              }}
            >
              {assistCatalogEntries
                .filter((e) => e.backend === "cactus")
                .map((e) => (
                  <option key={e.id} value={e.id} title={e.description}>
                    {e.label}
                  </option>
                ))}
            </select>
          </label>
          <p className="sync-help muted" style={{ marginTop: "0.35rem" }}>
            {t("assist.catalogHelp")}
          </p>
          <div className="sync-row" style={{ flexWrap: "wrap", gap: "0.4rem" }}>
            <button
              type="button"
              className="btn"
              disabled={assistBusy}
              onClick={() => {
                setAssistBusy(true);
                setAssistProgress(null);
                void ensureAssistCactus()
                  .then((s) => {
                    setAssist(s);
                    setOkMsg(
                      s.cactusReady
                        ? t("assist.cactusReady")
                        : t("assist.cactusMissing"),
                    );
                  })
                  .catch((e) =>
                    setError(e instanceof Error ? e.message : String(e)),
                  )
                  .finally(() => {
                    setAssistBusy(false);
                    setAssistProgress(null);
                  });
              }}
            >
              {assistBusy ? t("assist.installing") : t("assist.downloadModel")}
            </button>
            <label className="assist-web-toggle" style={{ marginInlineStart: "0.25rem" }}>
              <input
                type="checkbox"
                checked={assist?.webEnabled === true}
                onChange={(e) => {
                  const next = e.target.checked;
                  void assistSetPrefs({ webEnabled: next })
                    .then(setAssist)
                    .catch((err) =>
                      setError(err instanceof Error ? err.message : String(err)),
                    );
                }}
              />
              {t("assist.useWebDefault")}
            </label>
          </div>
          <label
            className="assist-web-toggle"
            style={{ display: "inline-flex", marginTop: "0.55rem" }}
          >
            <input
              type="checkbox"
              checked={assistPersistConversations}
              onChange={(e) => {
                const next = e.target.checked;
                setAssistPersistConversations(next);
                void patchSettings({ assistPersistConversations: next })
                  .catch((err) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            />
            {t("assist.persistConversations")}
          </label>
          <p className="sync-help muted" style={{ marginTop: "0.25rem" }}>
            {t("assist.persistConversationsHelp")}
          </p>
          <label
            className="assist-web-toggle"
            style={{ display: "inline-flex", marginTop: "0.55rem" }}
          >
            <input
              type="checkbox"
              checked={assistActionsEnabled}
              onChange={(e) => {
                const next = e.target.checked;
                setAssistActionsEnabledState(next);
                void setAssistActionsEnabled(next).catch((err) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }}
            />
            {t("assist.actionsEnabled")}
          </label>
          <p className="sync-help muted" style={{ marginTop: "0.25rem" }}>
            {t("assist.actionsEnabledHelp")}
          </p>
          <p className="sync-help muted" style={{ marginTop: "0.45rem" }}>
            {t("settings.assistMemoryHelp")}
          </p>
          <div className="insight-chart-title" style={{ marginTop: "1rem" }}>
            {t("assist.recipes")}
          </div>
          <p className="sync-help muted">{t("assist.recipesHelp")}</p>
          <p className="sync-help muted">
            {t("assist.recipesBuiltin")}:{" "}
            {builtinRecipes(t)
              .map((r) => r.title)
              .join(" · ")}
          </p>
          <div className="template-list">
            {recipesDraft.length === 0 ? (
              <p className="sync-help muted">{t("assist.recipesEmpty")}</p>
            ) : (
              recipesDraft.map((recipe) => (
                <div key={recipe.id} className="template-list-row">
                  <button
                    type="button"
                    className={`btn btn-ghost${selectedRecipeId === recipe.id ? " btn-primary" : ""}`}
                    onClick={() => setSelectedRecipeId(recipe.id)}
                  >
                    {recipe.title}
                    <span className="muted" style={{ marginInlineStart: "0.35rem" }}>
                      {recipe.mode === "selection"
                        ? t("assist.recipeModeSelection")
                        : t("assist.recipeModeNote")}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    title={t("common.delete")}
                    onClick={() => {
                      const next = recipesDraft.filter((x) => x.id !== recipe.id);
                      setRecipesDraft(next);
                      if (selectedRecipeId === recipe.id) {
                        setSelectedRecipeId(next[0]?.id ?? null);
                      }
                    }}
                  >
                    {t("common.delete")}
                  </button>
                </div>
              ))
            )}
          </div>
          <div className="sync-row" style={{ flexWrap: "wrap", gap: "0.4rem", marginTop: "0.45rem" }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const id = newUserRecipeId();
                const entry: AssistRecipe = {
                  id,
                  title: t("assist.newRecipeName"),
                  prompt: "",
                  mode: "note",
                };
                setRecipesDraft((prev) => [...prev, entry]);
                setSelectedRecipeId(id);
              }}
            >
              {t("assist.addRecipe")}
            </button>
            <button
              type="button"
              className="btn"
              disabled={recipesBusy}
              onClick={() => {
                void (async () => {
                  setRecipesBusy(true);
                  setError(null);
                  try {
                    await saveUserRecipes(recipesDraft);
                    await onAssistRecipesChange?.();
                    setOkMsg(t("assist.recipesSaved"));
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  } finally {
                    setRecipesBusy(false);
                  }
                })();
              }}
            >
              {t("assist.saveRecipes")}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={recipesBusy}
              onClick={() => {
                void (async () => {
                  setError(null);
                  const dest = await pickSavePath({
                    title: t("assist.exportRecipes"),
                    defaultPath: "assist-recipes.json",
                    filters: [
                      { name: "JSON", extensions: ["json"] },
                    ],
                  });
                  if (!dest) return;
                  setRecipesBusy(true);
                  try {
                    await writeTextFile(
                      dest,
                      JSON.stringify(
                        { version: 1, recipes: recipesDraft },
                        null,
                        2,
                      ),
                    );
                    setOkMsg(t("assist.recipesExported"));
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  } finally {
                    setRecipesBusy(false);
                  }
                })();
              }}
            >
              {t("assist.exportRecipes")}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={recipesBusy}
              onClick={() => {
                void (async () => {
                  setError(null);
                  const picked = await pickOpenPath({
                    title: t("assist.importRecipes"),
                    multiple: false,
                    filters: [
                      { name: "JSON", extensions: ["json"] },
                    ],
                  });
                  if (!picked || typeof picked !== "string") return;
                  setRecipesBusy(true);
                  try {
                    const raw = await readTextFile(picked);
                    const imported = parseRecipesImport(JSON.parse(raw));
                    const byId = new Map(
                      recipesDraft.map((r) => [r.id, r] as const),
                    );
                    for (const r of imported) byId.set(r.id, r);
                    const next = [...byId.values()];
                    setRecipesDraft(next);
                    setSelectedRecipeId(next[0]?.id ?? null);
                    await saveUserRecipes(next);
                    await onAssistRecipesChange?.();
                    setOkMsg(t("assist.recipesImported"));
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  } finally {
                    setRecipesBusy(false);
                  }
                })();
              }}
            >
              {t("assist.importRecipes")}
            </button>
          </div>
          {(() => {
            const selected =
              recipesDraft.find((x) => x.id === selectedRecipeId) ??
              recipesDraft[0];
            if (!selected) return null;
            return (
              <div style={{ marginTop: "0.75rem" }}>
                <label className="field-label" htmlFor="recipe-title">
                  {t("assist.recipeTitle")}
                </label>
                <input
                  id="recipe-title"
                  className="field"
                  value={selected.title}
                  onChange={(e) => {
                    const title = e.target.value;
                    setRecipesDraft((prev) =>
                      prev.map((x) =>
                        x.id === selected.id ? { ...x, title } : x,
                      ),
                    );
                  }}
                  aria-label={t("assist.recipeTitle")}
                />
                <label
                  className="field-label"
                  htmlFor="recipe-mode"
                  style={{ marginTop: "0.45rem", display: "block" }}
                >
                  {t("assist.recipeMode")}
                </label>
                <select
                  id="recipe-mode"
                  className="field"
                  value={selected.mode}
                  onChange={(e) => {
                    const mode =
                      e.target.value === "selection" ? "selection" : "note";
                    setRecipesDraft((prev) =>
                      prev.map((x) =>
                        x.id === selected.id ? { ...x, mode } : x,
                      ),
                    );
                  }}
                  aria-label={t("assist.recipeMode")}
                >
                  <option value="note">{t("assist.recipeModeNote")}</option>
                  <option value="selection">
                    {t("assist.recipeModeSelection")}
                  </option>
                </select>
                <label
                  className="field-label"
                  htmlFor="recipe-prompt"
                  style={{ marginTop: "0.45rem", display: "block" }}
                >
                  {t("assist.recipePrompt")}
                </label>
                <textarea
                  id="recipe-prompt"
                  className="field mono"
                  rows={4}
                  value={selected.prompt}
                  onChange={(e) => {
                    const prompt = e.target.value;
                    setRecipesDraft((prev) =>
                      prev.map((x) =>
                        x.id === selected.id ? { ...x, prompt } : x,
                      ),
                    );
                  }}
                  spellCheck
                  style={{ width: "100%", resize: "vertical" }}
                  aria-label={t("assist.recipePrompt")}
                />
              </div>
            );
          })()}
          {assistProgress && (
            <p className="sync-help muted" style={{ marginTop: "0.5rem" }}>
              {assistProgress}
            </p>
          )}
          {/* llama.cpp is the primary engine now, no longer behind Advanced (#72). */}
          {assist && (
            <div style={{ marginTop: "0.65rem" }}>
              <p className="sync-help muted">{t("assist.advancedHelp")}</p>
              {assist.llamaEnabled && (
                <>
                  <div
                    className="sync-row"
                    style={{ marginTop: "0.5rem", flexWrap: "wrap", gap: "0.4rem" }}
                  >
                    {(
                      [
                        ["cactus", "assist.backendCactus"],
                        ["llama", "assist.backendLlama"],
                      ] as const
                    ).map(([value, labelKey]) => (
                      <button
                        key={value}
                        type="button"
                        className={`btn ${assist.backend === value ? "btn-primary" : ""}`}
                        aria-pressed={assist.backend === value}
                        onClick={() => {
                          void assistSetPrefs({ backend: value })
                            .then(setAssist)
                            .catch((err) =>
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : String(err),
                              ),
                            );
                        }}
                      >
                        {t(labelKey)}
                      </button>
                    ))}
                  </div>
                  <label
                    className="meta-field"
                    style={{ display: "block", marginTop: "0.55rem" }}
                  >
                    <span className="meta-label">{t("assist.catalogLlama")}</span>
                    <select
                      className="field"
                      value={assist.llamaModel ?? ""}
                      disabled={assistBusy}
                      onChange={(e) => {
                        const llamaModel = e.target.value;
                        setAssistBusy(true);
                        setAssistProgress(null);
                        setError(null);
                        void (async () => {
                          try {
                            let s = await assistSetPrefs({
                              llamaModel,
                              backend: "llama",
                              llamaEnabled: true,
                            });
                            setAssist(s);
                            if (!s.llamaReady) {
                              s = await ensureAssistLlama();
                              setAssist(s);
                            }
                            setOkMsg(
                              s.llamaReady
                                ? t("assist.llamaReady")
                                : t("assist.llamaMissing"),
                            );
                          } catch (err) {
                            setError(
                              err instanceof Error
                                ? err.message
                                : String(err),
                            );
                          } finally {
                            setAssistBusy(false);
                            setAssistProgress(null);
                          }
                        })();
                      }}
                    >
                      {assistCatalogEntries
                        .filter((e) => e.backend === "llama")
                        .map((e) => (
                          <option
                            key={e.id}
                            value={e.id}
                            title={`${e.description}${e.license ? ` · ${e.license}` : ""}`}
                          >
                            {[
                              e.label,
                              formatModelSize(e.sizeBytes),
                              e.recommended ? `★ ${t("assist.recommended")}` : "",
                              e.fits === false && e.minRamGb
                                ? t("assist.needsRam", { gb: e.minRamGb })
                                : "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </option>
                        ))}
                    </select>
                  </label>
                  {(() => {
                    const sel = assistCatalogEntries.find((e) => e.id === assist.llamaModel);
                    const rec = assistCatalogEntries.find((e) => e.id === hardware?.recommendedModel);
                    return (
                      <p className="sync-help muted" style={{ marginTop: "0.4rem" }}>
                        {sel?.license ? `${t("assist.modelLicense", { license: sel.license })} ` : ""}
                        {hardware?.ramGb && rec
                          ? t("assist.hardwareLine", { gb: hardware.ramGb, model: rec.label })
                          : ""}
                        {sel && sel.fits === false ? ` ${t("assist.tooBigWarning")}` : ""}
                      </p>
                    );
                  })()}
                  <p className="sync-help muted" style={{ marginTop: "0.4rem" }}>
                    {assist.llamaReady
                      ? t("assist.llamaReady")
                      : t("assist.llamaMissing")}
                  </p>
                  <HfModelsSection
                    activeModel={assist.llamaModel}
                    confirm={confirm}
                    onError={setError}
                    onOk={setOkMsg}
                    onChanged={(s) => {
                      if (s) setAssist(s);
                      else void assistStatus().then(setAssist).catch(() => {});
                      void assistCatalog()
                        .then(setAssistCatalogEntries)
                        .catch(() => {});
                    }}
                  />
                  <button
                    type="button"
                    className="btn"
                    disabled={assistBusy}
                    style={{ marginTop: "0.4rem" }}
                    onClick={() => {
                      setAssistBusy(true);
                      setAssistProgress(null);
                      void ensureAssistLlama()
                        .then((s) => {
                          setAssist(s);
                          setOkMsg(
                            s.llamaReady
                              ? t("assist.llamaReady")
                              : t("assist.llamaMissing"),
                          );
                        })
                        .catch((e) =>
                          setError(
                            e instanceof Error ? e.message : String(e),
                          ),
                        )
                        .finally(() => {
                          setAssistBusy(false);
                          setAssistProgress(null);
                        });
                    }}
                  >
                    {assistBusy
                      ? t("assist.installing")
                      : t("assist.downloadLlama")}
                  </button>
                  {assistBusy && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ marginTop: "0.4rem", marginInlineStart: "0.4rem" }}
                      onClick={() => void cancelModelDownload("assist-model")}
                    >
                      {t("common.cancelDownload")}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </section>
        )}

        {show("dictation") && (
        <section className="sync-card" data-settings-section="dictation">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("dictation")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.dictation")}</div>
          <p className="sync-help muted">{t("settings.dictationHelp")}</p>
          <label className="meta-field" style={{ display: "block", marginTop: "0.55rem" }}>
            <span className="meta-label">{t("settings.dictationLanguage")}</span>
            <select
              className="field"
              value={sttLanguage}
              disabled={sttBusy}
              onChange={(e) =>
                void changeSttLanguage(e.target.value as SttLanguage)
              }
            >
              {STT_LANGUAGES.map((value) => (
                <option key={value} value={value}>
                  {sttLanguageLabel(value, t("common.auto"))}
                </option>
              ))}
            </select>
          </label>
          <p className="meta-label" style={{ marginTop: "0.65rem" }}>
            {t("settings.dictationModelSize")}
          </p>
          <div className="sync-row" style={{ flexWrap: "wrap", gap: "0.4rem" }}>
            {STT_WHISPER_SIZES.map((value) => (
              <button
                key={value}
                type="button"
                className={`btn ${sttWhisperSize === value ? "btn-primary" : ""}`}
                aria-pressed={sttWhisperSize === value}
                disabled={sttBusy}
                onClick={() => void changeSttWhisperSize(value)}
              >
                {t(`settings.whisperSize.${value}`)}
              </button>
            ))}
            {sttBusy && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void cancelModelDownload("whisper-model")}
              >
                {t("common.cancelDownload")}
              </button>
            )}
          </div>
          {sttProgress && (
            <p className="sync-help muted" style={{ marginTop: "0.5rem" }}>
              {sttProgress}
            </p>
          )}
        </section>
        )}

        {show("readAloud") && (
        <section
          className="sync-card"
          data-settings-section="readAloud"
          tabIndex={-1}
        >
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("readAloud")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.readAloud")}</div>
          <p className="sync-help muted">{t("settings.readAloudHelp")}</p>
          <p className="sync-help muted" style={{ marginTop: "0.55rem" }}>
            {ttsSidecarPresent == null
              ? t("common.loading")
              : ttsSidecarPresent
                ? t("settings.readAloudEngineReady")
                : t("settings.readAloudEngineMissing")}
          </p>
          <p className="sync-help muted">
            {t("settings.readAloudVoicesInstalled", { count: ttsVoiceCount })}
          </p>
        </section>
        )}

        {show("editor") && (
        <section className="sync-card" data-settings-section="editor">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("editor")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.editor")}</div>
          <p className="sync-help muted">{t("settings.editorHelp")}</p>
          <div className="sync-row" style={{ marginTop: "0.65rem" }}>
            <label className="meta-field" style={{ flex: 1 }}>
              <span className="meta-label">{t("settings.fontSize")}</span>
              <input
                className="field"
                type="number"
                min={11}
                max={22}
                step={0.5}
                value={fontDraft}
                onChange={(e) => setFontDraft(e.target.value)}
              />
            </label>
            <label className="meta-field" style={{ flex: 1 }}>
              <span className="meta-label">{t("settings.tabWidth")}</span>
              <input
                className="field"
                type="number"
                min={2}
                max={8}
                step={1}
                value={tabDraft}
                onChange={(e) => setTabDraft(e.target.value)}
              />
            </label>
            <label className="meta-field" style={{ flex: 1 }}>
              <span className="meta-label">{t("settings.saveDebounce")}</span>
              <input
                className="field"
                type="number"
                min={150}
                max={5000}
                step={50}
                value={debounceDraft}
                onChange={(e) => setDebounceDraft(e.target.value)}
              />
            </label>
          </div>
          <button
            type="button"
            className="btn"
            style={{ marginTop: "0.55rem" }}
            onClick={() => void saveEditorPrefs()}
          >
            {t("settings.saveEditorPrefs")}
          </button>
          <label className="sync-check" style={{ marginTop: "0.75rem" }}>
            <input
              type="checkbox"
              checked={editorSpellcheck}
              onChange={(e) => {
                const enabled = e.target.checked;
                setEditorSpellcheckState(enabled);
                void setEditorSpellcheck(enabled)
                  .then(() => {
                    onSpellcheckChange?.(enabled);
                    setOkMsg(
                      enabled
                        ? t("settings.spellcheckOn")
                        : t("settings.spellcheckOff"),
                    );
                  })
                  .catch((err) => {
                    setEditorSpellcheckState(!enabled);
                    setError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
              }}
            />
            {t("settings.spellcheck")}
          </label>
        </section>
        )}

        {show("background") && (
        <section className="sync-card" data-settings-section="background">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("background")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.background")}</div>
          <p className="sync-help muted">{t("settings.backgroundHelp")}</p>
          <label className="sync-check">
            <input
              type="checkbox"
              checked={runInBackground}
              onChange={(e) => {
                const enabled = e.target.checked;
                setRunInBackgroundState(enabled);
                void setRunInBackground(enabled)
                  .then(() =>
                    setOkMsg(
                      enabled
                        ? t("settings.trayModeOn")
                        : t("settings.trayModeOff"),
                    ),
                  )
                  .catch((err) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            />
            {t("settings.trayMode")}
          </label>
          <p className="sync-help muted" style={{ marginTop: "0.85rem" }}>
            {t("settings.launchAgentHelp")}
          </p>
          <label className="sync-check">
            <input
              type="checkbox"
              checked={launchAgentReminders}
              onChange={(e) => {
                const enabled = e.target.checked;
                setLaunchAgentRemindersState(enabled);
                void setLaunchAgentReminders(enabled)
                  .then(() =>
                    setOkMsg(
                      enabled
                        ? t("settings.launchAgentOn")
                        : t("settings.launchAgentOff"),
                    ),
                  )
                  .catch((err) => {
                    setLaunchAgentRemindersState(!enabled);
                    setError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
              }}
            />
            {t("settings.launchAgent")}
          </label>

          <p className="sync-help muted" style={{ marginTop: "0.85rem" }}>
            {t("settings.notificationsHelp")}
          </p>
          {notifGranted === false && (
            <div className="sync-row" style={{ marginBottom: "0.55rem" }}>
              <span className="muted" style={{ fontSize: "0.8rem" }}>
                {t("settings.notificationsOff")}
              </span>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void ensureNotificationPermission().then((ok) => {
                    setNotifGranted(ok);
                    setOkMsg(
                      ok
                        ? t("settings.permissionGranted")
                        : t("settings.permissionDenied"),
                    );
                  });
                }}
              >
                {t("settings.enableNotifications")}
              </button>
            </div>
          )}
          <label className="meta-field" style={{ display: "block" }}>
            <span className="meta-label">{t("settings.pollMinutes")}</span>
            <input
              className="field"
              type="number"
              min={1}
              max={120}
              value={pollMinutes}
              onChange={(e) => setPollMinutes(Number(e.target.value) || 1)}
            />
          </label>
          <div className="sync-row" style={{ marginTop: "0.45rem" }}>
            <label className="meta-field" style={{ flex: 1 }}>
              <span className="meta-label">{t("settings.quietStart")}</span>
              <input
                className="field"
                placeholder="22:00"
                value={quietStart}
                onChange={(e) => setQuietStart(e.target.value)}
                spellCheck={false}
              />
            </label>
            <label className="meta-field" style={{ flex: 1 }}>
              <span className="meta-label">{t("settings.quietEnd")}</span>
              <input
                className="field"
                placeholder="08:00"
                value={quietEnd}
                onChange={(e) => setQuietEnd(e.target.value)}
                spellCheck={false}
              />
            </label>
          </div>
          <div className="sync-row" style={{ marginTop: "0.55rem" }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                void setNotificationPrefs({
                  pollMinutes: Math.max(1, pollMinutes),
                  quietHoursStart: quietStart.trim() || null,
                  quietHoursEnd: quietEnd.trim() || null,
                })
                  .then(() => setOkMsg(t("settings.notifPrefsSaved")))
                  .catch((err) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            >
              {t("settings.saveNotifPrefs")}
            </button>
          </div>

          <label className="sync-check" style={{ marginTop: "0.85rem" }}>
            <input
              type="checkbox"
              checked={focusSessionLog}
              onChange={(e) => {
                const enabled = e.target.checked;
                setFocusSessionLogState(enabled);
                void setFocusSessionLog(enabled)
                  .then(() =>
                    setOkMsg(
                      enabled
                        ? t("settings.focusLogOn")
                        : t("settings.focusLogOff"),
                    ),
                  )
                  .catch((err) => {
                    setFocusSessionLogState(!enabled);
                    setError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
              }}
            />
            {t("settings.focusLog")}
          </label>
          <div className="settings-field" style={{ marginTop: "0.75rem" }}>
            <div className="muted" style={{ marginBottom: "0.35rem" }}>
              {t("settings.focusMarkTaskDone")}
            </div>
            <div
              className="segmented"
              role="group"
              aria-label={t("settings.focusMarkTaskDone")}
            >
              {(
                [
                  ["ask", "settings.focusMarkTaskAsk"],
                  ["always", "settings.focusMarkTaskAlways"],
                  ["never", "settings.focusMarkTaskNever"],
                ] as const
              ).map(([mode, labelKey]) => (
                <button
                  key={mode}
                  type="button"
                  className={focusMarkTaskDone === mode ? "active" : ""}
                  aria-pressed={focusMarkTaskDone === mode}
                  onClick={() => {
                    const prev = focusMarkTaskDone;
                    setFocusMarkTaskDoneState(mode);
                    void setFocusMarkTaskDone(mode)
                      .then(() => setOkMsg(t("settings.focusMarkTaskSaved")))
                      .catch((err) => {
                        setFocusMarkTaskDoneState(prev);
                        setError(
                          err instanceof Error ? err.message : String(err),
                        );
                      });
                  }}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
            <p className="muted" style={{ marginTop: "0.35rem", fontSize: "0.75rem" }}>
              {t("settings.focusMarkTaskHelp")}
            </p>
          </div>
          <label className="sync-check" style={{ marginTop: "0.55rem" }}>
            <input
              type="checkbox"
              checked={focusSoundsEnabled}
              onChange={(e) => {
                const enabled = e.target.checked;
                setFocusSoundsEnabled(enabled);
                void setFocusSoundPrefs({
                  soundsEnabled: enabled,
                  ambientEnabled: focusAmbientEnabled,
                })
                  .then(() =>
                    setOkMsg(
                      enabled
                        ? t("settings.focusSoundsOn")
                        : t("settings.focusSoundsOff"),
                    ),
                  )
                  .catch((err) => {
                    setFocusSoundsEnabled(!enabled);
                    setError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
              }}
            />
            {t("settings.focusSounds")}
          </label>
          <label className="sync-check" style={{ marginTop: "0.45rem" }}>
            <input
              type="checkbox"
              checked={focusAmbientEnabled}
              onChange={(e) => {
                const enabled = e.target.checked;
                setFocusAmbientEnabled(enabled);
                void setFocusSoundPrefs({
                  soundsEnabled: focusSoundsEnabled,
                  ambientEnabled: enabled,
                })
                  .then(() =>
                    setOkMsg(
                      enabled
                        ? t("settings.focusAmbientOn")
                        : t("settings.focusAmbientOff"),
                    ),
                  )
                  .catch((err) => {
                    setFocusAmbientEnabled(!enabled);
                    setError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
              }}
            />
            {t("settings.focusAmbient")}
          </label>
          {sessions.length > 0 && (
            <div className="session-log-panel">
              <div className="insight-chart-title" style={{ marginTop: "0.85rem" }}>
                {t("settings.recentSessions")}
                <span className="muted" style={{ marginInlineStart: "0.5rem" }}>
                  {t("settings.minTotal", {
                    count: sessions.reduce(
                      (n: number, s) => n + s.minutes,
                      0,
                    ),
                  })}
                </span>
              </div>
              <ul className="session-log-list">
                {[...sessions].reverse().map((s, i) => (
                  <li key={`${s.ts}:${i}`} className="session-log-item">
                    <span className="mono muted">{s.ts.slice(0, 16)}</span>
                    <span>
                      {s.mode} · {s.minutes}m
                    </span>
                    {s.notePath ? (
                      onOpenNote ? (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ padding: "0.1rem 0.35rem", fontSize: "0.75rem" }}
                          onClick={() => onOpenNote(s.notePath!)}
                        >
                          {s.notePath}
                        </button>
                      ) : (
                        <span className="mono muted">{s.notePath}</span>
                      )
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
        )}

        {show("templates") && (
        <section className="sync-card" data-settings-section="templates">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("templates")}
            </div>
          )}
              <div className="insight-chart-title">
                {t("settings.noteTemplates")}
              </div>
              <p className="sync-help muted">
                {t("settings.noteTemplatesHelp")}
              </p>
              <div className="template-list">
                {templatesDraft.map((tmpl) => (
                  <div key={tmpl.id} className="template-list-row">
                    <button
                      type="button"
                      className={`btn btn-ghost${selectedTemplateId === tmpl.id ? " btn-primary" : ""}`}
                      onClick={() => setSelectedTemplateId(tmpl.id)}
                    >
                      {tmpl.name}
                      {tmpl.id === defaultTemplateId
                        ? ` · ${t("settings.defaultTemplate")}`
                        : ""}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={tmpl.id === defaultTemplateId}
                      title={t("settings.setDefaultTemplate")}
                      onClick={() => setDefaultTemplateId(tmpl.id)}
                    >
                      {t("settings.setDefaultTemplate")}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={templatesDraft.length <= 1}
                      title={t("common.delete")}
                      onClick={() => {
                        const next = templatesDraft.filter(
                          (x) => x.id !== tmpl.id,
                        );
                        setTemplatesDraft(next);
                        if (selectedTemplateId === tmpl.id) {
                          setSelectedTemplateId(next[0]!.id);
                        }
                        if (defaultTemplateId === tmpl.id) {
                          setDefaultTemplateId(next[0]!.id);
                        }
                      }}
                    >
                      {t("common.delete")}
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="btn"
                style={{ marginTop: "0.45rem" }}
                onClick={() => {
                  const id = `tmpl-${Date.now()}`;
                  const entry: NoteTemplateEntry = {
                    id,
                    name: t("settings.newTemplateName"),
                    body: DEFAULT_NOTE_TEMPLATE,
                  };
                  setTemplatesDraft((prev) => [...prev, entry]);
                  setSelectedTemplateId(id);
                }}
              >
                {t("settings.addTemplate")}
              </button>
              {(() => {
                const selected =
                  templatesDraft.find((x) => x.id === selectedTemplateId) ??
                  templatesDraft[0];
                if (!selected) return null;
                return (
                  <div style={{ marginTop: "0.75rem" }}>
                    <label className="field-label" htmlFor="tmpl-name">
                      {t("settings.templateName")}
                    </label>
                    <input
                      id="tmpl-name"
                      className="field"
                      value={selected.name}
                      onChange={(e) => {
                        const name = e.target.value;
                        setTemplatesDraft((prev) =>
                          prev.map((x) =>
                            x.id === selected.id ? { ...x, name } : x,
                          ),
                        );
                      }}
                      aria-label={t("settings.templateName")}
                    />
                    <label
                      className="field-label"
                      htmlFor="tmpl-body"
                      style={{ marginTop: "0.45rem", display: "block" }}
                    >
                      {t("settings.templateBody")}
                    </label>
                    <textarea
                      id="tmpl-body"
                      className="field mono"
                      rows={5}
                      value={selected.body}
                      onChange={(e) => {
                        const body = e.target.value;
                        setTemplatesDraft((prev) =>
                          prev.map((x) =>
                            x.id === selected.id ? { ...x, body } : x,
                          ),
                        );
                      }}
                      spellCheck={false}
                      placeholder={DEFAULT_NOTE_TEMPLATE}
                      style={{ width: "100%", resize: "vertical" }}
                      aria-label={t("settings.templateBody")}
                    />
                  </div>
                );
              })()}
              <button
                type="button"
                className="btn"
                style={{ marginTop: "0.55rem" }}
                onClick={() => {
                  void onNoteTemplatesChange(
                    templatesDraft,
                    defaultTemplateId,
                  );
                  setOkMsg(t("settings.templatesSaved"));
                }}
              >
                {t("settings.saveTemplates")}
              </button>
        </section>
        )}

        {show("git") && (
        <section className="sync-card" data-settings-section="git">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("git")}
            </div>
          )}
              <div className="insight-chart-title">{t("settings.git")}</div>
              <p className="sync-help muted">{t("settings.gitHelp")}</p>
              <label className="field-label" htmlFor="git-user-name">
                {t("common.name")}
              </label>
              <input
                id="git-user-name"
                className="field"
                value={gitNameDraft}
                onChange={(e) => setGitNameDraft(e.target.value)}
                placeholder={t("common.brand")}
                aria-label={t("settings.gitUserName")}
              />
              <label className="field-label" htmlFor="git-user-email">
                Email
              </label>
              <input
                id="git-user-email"
                className="field"
                value={gitEmailDraft}
                onChange={(e) => setGitEmailDraft(e.target.value)}
                placeholder="forget-me-note@local"
                aria-label={t("settings.gitUserEmail")}
              />
              <button
                type="button"
                className="btn"
                style={{ marginTop: "0.55rem" }}
                onClick={() => {
                  void onGitIdentityChange(gitNameDraft, gitEmailDraft);
                  setOkMsg(t("settings.gitSaved"));
                }}
              >
                {t("settings.saveGit")}
              </button>
        </section>
        )}

        {show("export") && (
        <section className="sync-card" data-settings-section="export">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("export")}
            </div>
          )}
              <div className="insight-chart-title">{t("settings.export")}</div>
              <p className="sync-help muted">{t("settings.exportHelp")}</p>
              <button
                type="button"
                className="btn"
                disabled={exportBusy}
                onClick={() => {
                  void (async () => {
                    setError(null);
                    setOkMsg(null);
                    const dest = await pickSavePath({
                      title: "Export vault zip",
                      defaultPath: "vault.zip",
                      filters: [
                        { name: t("settings.zipArchive"), extensions: ["zip"] },
                      ],
                    });
                    if (!dest) return;
                    setExportBusy(true);
                    try {
                      const path = await exportVaultZip(dest);
                      setOkMsg(`${t("settings.export")}: ${path}`);
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : String(err),
                      );
                    } finally {
                      setExportBusy(false);
                    }
                  })();
                }}
              >
                {exportBusy ? t("settings.exportBusy") : t("settings.exportZip")}
              </button>

              <div className="insight-chart-title" style={{ marginTop: "1rem" }}>
                {t("settings.batchExport")}
              </div>
              <p className="sync-help muted">{t("settings.batchExportHelp")}</p>
              <div className="sync-row" style={{ flexWrap: "wrap", gap: "0.4rem" }}>
                {(
                  [
                    ["folder", "settings.batchByFolder"],
                    ["tag", "settings.batchByTag"],
                    ["all", "settings.batchAllNotes"],
                  ] as const
                ).map(([value, labelKey]) => (
                  <button
                    key={value}
                    type="button"
                    className={`btn ${batchMode === value ? "btn-primary" : ""}`}
                    aria-pressed={batchMode === value}
                    onClick={() => setBatchMode(value)}
                  >
                    {t(labelKey)}
                  </button>
                ))}
              </div>
              {batchMode === "folder" && (
                <label className="meta-field" style={{ display: "block", marginTop: "0.55rem" }}>
                  <span className="meta-label">{t("settings.batchFolder")}</span>
                  <select
                    className="field"
                    value={batchFolder}
                    onChange={(e) => setBatchFolder(e.target.value)}
                  >
                    <option value="">{t("settings.batchRootFolder")}</option>
                    {folders.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {batchMode === "tag" && (
                <label className="meta-field" style={{ display: "block", marginTop: "0.55rem" }}>
                  <span className="meta-label">{t("settings.batchTag")}</span>
                  <select
                    className="field"
                    value={batchTag}
                    onChange={(e) => setBatchTag(e.target.value)}
                  >
                    <option value="">{t("settings.batchPickTag")}</option>
                    {(vaultIndex?.tags ?? []).map((tag) => (
                      <option key={tag.key} value={tag.label}>
                        #{tag.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                type="button"
                className="btn"
                style={{ marginTop: "0.55rem" }}
                disabled={
                  batchBusy ||
                  notes.length === 0 ||
                  (batchMode === "tag" && !batchTag) ||
                  !vaultIndex
                }
                onClick={() => {
                  void (async () => {
                    if (!vaultIndex) return;
                    setError(null);
                    setOkMsg(null);
                    const scope: BatchExportScope =
                      batchMode === "all"
                        ? { kind: "all" }
                        : batchMode === "tag"
                          ? { kind: "tag", tag: batchTag }
                          : { kind: "folder", folder: batchFolder };
                    const selected = resolveBatchNotes(notes, vaultIndex, scope);
                    if (selected.length === 0) {
                      setError(t("settings.batchEmpty"));
                      return;
                    }
                    const dest = await pickSavePath({
                      title: t("settings.batchExport"),
                      defaultPath: "notes-html.zip",
                      filters: [
                        { name: t("settings.zipArchive"), extensions: ["zip"] },
                      ],
                    });
                    if (!dest) return;
                    setBatchBusy(true);
                    try {
                      const { path, count } = await batchExportHtmlZip(
                        selected,
                        dest,
                      );
                      setOkMsg(
                        t("settings.batchExportDone", { count, path }),
                      );
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : String(err),
                      );
                    } finally {
                      setBatchBusy(false);
                    }
                  })();
                }}
              >
                {batchBusy
                  ? t("settings.exportBusy")
                  : t("settings.batchExportRun")}
              </button>

              <div className="insight-chart-title" style={{ marginTop: "1rem" }}>
                {t("settings.publishSite")}
              </div>
              <p className="sync-help muted">{t("settings.publishSiteHelp")}</p>
              <button
                type="button"
                className="btn"
                style={{ marginTop: "0.35rem" }}
                disabled={
                  publishBusy ||
                  notes.length === 0 ||
                  (batchMode === "tag" && !batchTag) ||
                  !vaultIndex
                }
                onClick={() => {
                  void (async () => {
                    if (!vaultIndex) return;
                    setError(null);
                    setOkMsg(null);
                    const scope: BatchExportScope =
                      batchMode === "all"
                        ? { kind: "all" }
                        : batchMode === "tag"
                          ? { kind: "tag", tag: batchTag }
                          : { kind: "folder", folder: batchFolder };
                    const selected = resolveBatchNotes(notes, vaultIndex, scope);
                    if (selected.length === 0) {
                      setError(t("settings.batchEmpty"));
                      return;
                    }
                    const destDir = await pickFolderPath({
                      directory: true,
                      multiple: false,
                      title: t("settings.publishSitePick"),
                    });
                    if (!destDir || Array.isArray(destDir)) return;
                    setPublishBusy(true);
                    try {
                      const result = await publishStaticSite({
                        notes,
                        allNotes: notes,
                        index: vaultIndex,
                        scope,
                        destDir,
                      });
                      setOkMsg(
                        t("settings.publishSiteDone", {
                          pages: result.pageCount,
                          media: result.mediaCount,
                          path: result.dest,
                        }),
                      );
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : String(err),
                      );
                    } finally {
                      setPublishBusy(false);
                    }
                  })();
                }}
              >
                {publishBusy
                  ? t("settings.exportBusy")
                  : t("settings.publishSiteRun")}
              </button>
        </section>
        )}

        {show("remoteMedia") && (
        <section className="sync-card" data-settings-section="remoteMedia">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("remoteMedia")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.remoteMedia")}</div>
          <p className="sync-help muted">{t("settings.remoteMediaHelp")}</p>
          {s3Status && (
            <p className="sync-help muted">
              {s3Status.awsCliPresent
                ? t("settings.remoteMediaAwsOk")
                : t("settings.remoteMediaAwsMissing")}
              {s3Status.configured
                ? ` · ${t("settings.remoteMediaConfigured")}`
                : ` · ${t("settings.remoteMediaNotConfigured")}`}
            </p>
          )}
          <label className="meta-field" style={{ display: "block", marginTop: "0.55rem" }}>
            <span className="meta-label">{t("settings.remoteMediaBucket")}</span>
            <input
              className="field"
              value={s3Bucket}
              onChange={(e) => setS3Bucket(e.target.value)}
              placeholder="my-vault-media"
            />
          </label>
          <label className="meta-field" style={{ display: "block", marginTop: "0.45rem" }}>
            <span className="meta-label">{t("settings.remoteMediaPrefix")}</span>
            <input
              className="field"
              value={s3Prefix}
              onChange={(e) => setS3Prefix(e.target.value)}
              placeholder="media/"
            />
          </label>
          <label className="meta-field" style={{ display: "block", marginTop: "0.45rem" }}>
            <span className="meta-label">{t("settings.remoteMediaRegion")}</span>
            <input
              className="field"
              value={s3Region}
              onChange={(e) => setS3Region(e.target.value)}
              placeholder="eu-west-1"
            />
          </label>
          <label className="meta-field" style={{ display: "block", marginTop: "0.45rem" }}>
            <span className="meta-label">{t("settings.remoteMediaUrlBase")}</span>
            <input
              className="field"
              value={s3UrlBase}
              onChange={(e) => setS3UrlBase(e.target.value)}
              placeholder="https://cdn.example.com"
            />
          </label>
          <button
            type="button"
            className="btn"
            style={{ marginTop: "0.65rem" }}
            disabled={s3Busy}
            onClick={() => {
              setS3Busy(true);
              setError(null);
              void patchSettings({
                    mediaS3Bucket: s3Bucket.trim() || null,
                    mediaS3Prefix: s3Prefix.trim() || "media/",
                    mediaS3Region: s3Region.trim() || null,
                    mediaUrlBase: s3UrlBase.trim() || null,
                  })
                .then(() => mediaRemoteStatus())
                .then((st) => {
                  setS3Status(st);
                  setOkMsg(t("settings.remoteMediaSaved"));
                })
                .catch((err) =>
                  setError(err instanceof Error ? err.message : String(err)),
                )
                .finally(() => setS3Busy(false));
            }}
          >
            {s3Busy ? t("common.saving") : t("settings.remoteMediaSave")}
          </button>
        </section>
        )}

        {show("backups") && (
        <section className="sync-card" data-settings-section="backups">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("backups")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.backups")}</div>
          <p className="sync-help muted">{t("settings.backupsHelp")}</p>
          <label className="assist-web-toggle" style={{ marginTop: "0.55rem" }}>
            <input
              type="checkbox"
              checked={backupEnabled}
              onChange={(e) => setBackupEnabled(e.target.checked)}
            />
            {t("settings.backupsEnable")}
          </label>
          <label className="meta-field" style={{ display: "block", marginTop: "0.55rem" }}>
            <span className="meta-label">{t("settings.backupsFolder")}</span>
            <div className="sync-row" style={{ gap: "0.4rem", flexWrap: "wrap" }}>
              <input
                className="field"
                style={{ flex: 1, minWidth: "12rem" }}
                value={backupFolder}
                onChange={(e) => setBackupFolder(e.target.value)}
                placeholder="/path/to/backups"
                spellCheck={false}
              />
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void (async () => {
                    const dest = await open({
                      directory: true,
                      multiple: false,
                      title: t("settings.backupsPickFolder"),
                    });
                    if (!dest || Array.isArray(dest)) return;
                    setBackupFolder(dest);
                  })();
                }}
              >
                {t("settings.backupsPickFolder")}
              </button>
            </div>
          </label>
          <label className="meta-field" style={{ display: "block", marginTop: "0.45rem" }}>
            <span className="meta-label">{t("settings.backupsInterval")}</span>
            <input
              className="field"
              type="number"
              min={1}
              max={168}
              value={backupIntervalHours}
              onChange={(e) =>
                setBackupIntervalHours(
                  Math.min(168, Math.max(1, Number(e.target.value) || 24)),
                )
              }
            />
          </label>
          <label className="meta-field" style={{ display: "block", marginTop: "0.45rem" }}>
            <span className="meta-label">{t("settings.backupsRetain")}</span>
            <input
              className="field"
              type="number"
              min={1}
              max={50}
              value={backupRetain}
              onChange={(e) =>
                setBackupRetain(
                  Math.min(50, Math.max(1, Number(e.target.value) || 7)),
                )
              }
            />
          </label>
          {backupLastAtMs != null && (
            <p className="sync-help muted" style={{ marginTop: "0.45rem" }}>
              {t("settings.backupsLast", {
                when: new Date(backupLastAtMs).toLocaleString(),
              })}
            </p>
          )}
          <div className="sync-row" style={{ marginTop: "0.65rem", gap: "0.4rem", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn"
              disabled={backupBusy}
              onClick={() => {
                setBackupBusy(true);
                setError(null);
                void setBackupPrefs({
                  enabled: backupEnabled,
                  folder: backupFolder.trim() || null,
                  intervalHours: backupIntervalHours,
                  retain: backupRetain,
                })
                  .then(() => getAppConfig())
                  .then((c) => {
                    setBackupEnabled(c.backupEnabled);
                    setBackupFolder(c.backupFolder ?? "");
                    setBackupIntervalHours(c.backupIntervalHours);
                    setBackupRetain(c.backupRetain);
                    setBackupLastAtMs(c.backupLastAtMs);
                    setOkMsg(t("settings.backupsSaved"));
                  })
                  .catch((err) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  )
                  .finally(() => setBackupBusy(false));
              }}
            >
              {backupBusy ? t("common.saving") : t("settings.backupsSave")}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={backupBusy || !backupFolder.trim()}
              onClick={() => {
                setBackupBusy(true);
                setError(null);
                void (async () => {
                  try {
                    await setBackupPrefs({
                      enabled: backupEnabled,
                      folder: backupFolder.trim() || null,
                      intervalHours: backupIntervalHours,
                      retain: backupRetain,
                    });
                    const path = await runVaultBackup({
                      folder: backupFolder.trim() || null,
                      retain: backupRetain,
                    });
                    const c = await getAppConfig();
                    setBackupLastAtMs(c.backupLastAtMs);
                    setOkMsg(t("settings.backupsDone", { path }));
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  } finally {
                    setBackupBusy(false);
                  }
                })();
              }}
            >
              {backupBusy ? t("settings.backupsBusy") : t("settings.backupsNow")}
            </button>
          </div>
        </section>
        )}

        {show("capture") && (
        <section className="sync-card" data-settings-section="capture">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("capture")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.capture")}</div>
          <p className="sync-help muted">{t("settings.captureHelp")}</p>
          <label className="meta-field" style={{ display: "block", marginTop: "0.55rem" }}>
            <span className="meta-label">{t("settings.inboxPath")}</span>
            <input
              className="field mono"
              value={inboxPathDraft}
              onChange={(e) => setInboxPathDraft(e.target.value)}
              placeholder="Inbox.md"
              spellCheck={false}
            />
          </label>
          <label className="sync-check" style={{ marginTop: "0.55rem" }}>
            <input
              type="checkbox"
              checked={captureToInbox}
              onChange={(e) => setCaptureToInbox(e.target.checked)}
            />
            {t("settings.captureToInbox")}
          </label>
          <p className="sync-help muted">{t("settings.captureToInboxHelp")}</p>
          <label className="sync-check" style={{ marginTop: "0.45rem" }}>
            <input
              type="checkbox"
              checked={inboxFileBacklink}
              onChange={(e) => setInboxFileBacklink(e.target.checked)}
            />
            {t("settings.inboxFileBacklink")}
          </label>
          <label className="sync-check" style={{ marginTop: "0.45rem" }}>
            <input
              type="checkbox"
              checked={captureStampSource}
              onChange={(e) => setCaptureStampSource(e.target.checked)}
            />
            {t("settings.captureStampSource")}
          </label>
          <label className="sync-check" style={{ marginTop: "0.45rem" }}>
            <input
              type="checkbox"
              checked={captureStampFrontApp}
              disabled={!captureStampSource}
              onChange={(e) => setCaptureStampFrontApp(e.target.checked)}
            />
            {t("settings.captureStampFrontApp")}
          </label>
          <p className="sync-help muted">{t("settings.captureStampHelp")}</p>
          <label className="sync-check" style={{ marginTop: "0.65rem" }}>
            <input
              type="checkbox"
              checked={briefShowOnOpen}
              onChange={(e) => setBriefShowOnOpen(e.target.checked)}
            />
            {t("settings.briefShowOnOpen")}
          </label>
          <p className="sync-help muted">{t("settings.briefShowOnOpenHelp")}</p>
          <button
            type="button"
            className="btn"
            style={{ marginTop: "0.55rem" }}
            onClick={() => {
              void (async () => {
                try {
                  await patchSettings({
                    inboxPath: inboxPathDraft.trim() || "Inbox.md",
                    captureToInbox,
                    inboxFileBacklink,
                    captureStampSource,
                    captureStampFrontApp,
                  });
                  const cfg = await getAppConfig();
                  await setBriefPrefs({
                    showOnOpen: briefShowOnOpen,
                    dismissedDay: briefShowOnOpen
                      ? null
                      : (cfg.briefDismissedDay ?? null),
                  });
                  setOkMsg(t("settings.captureSaved"));
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                }
              })();
            }}
          >
            {t("common.save")}
          </button>
          <BookmarkletLink onCopied={(msg) => setOkMsg(msg)} />
        </section>
        )}

        {show("vaultImport") && (
        <section className="sync-card" data-settings-section="vaultImport">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("vaultImport")}
            </div>
          )}
          <div className="insight-chart-title">{t("import.title")}</div>
          <p className="sync-help muted">{t("import.help")}</p>
          <div
            className="sync-row"
            style={{ flexWrap: "wrap", gap: "0.4rem", marginTop: "0.55rem" }}
          >
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setImportWizardOpen(true)}
            >
              {t("import.openWizard")}
            </button>
          </div>
        </section>
        )}

        {show("vaultHealth") && (
        <section className="sync-card" data-settings-section="vaultHealth">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("vaultHealth")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.vaultHealth")}</div>
          <p className="sync-help muted">{t("settings.vaultHealthHelp")}</p>
          <div
            className="sync-row"
            style={{ flexWrap: "wrap", gap: "0.4rem", marginTop: "0.55rem" }}
          >
            <button
              type="button"
              className="btn"
              disabled={healthBusy}
              onClick={() => {
                setHealthBusy(true);
                setError(null);
                void runVaultHealthCheck(notes)
                  .then(applyHealthReport)
                  .catch((err) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  )
                  .finally(() => setHealthBusy(false));
              }}
            >
              {healthBusy
                ? t("settings.vaultHealthBusy")
                : t("settings.vaultHealthRun")}
            </button>
            {healthReport && healthReport.brokenWiki.length > 0 ? (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={healthBusy}
                onClick={() => void fixAllStubs()}
              >
                {t("settings.vaultHealthFixAllStubs")}
              </button>
            ) : null}
          </div>
          {healthReport && (
            <div style={{ marginTop: "0.75rem" }}>
              <div style={{ marginBottom: "0.65rem" }}>
                <div className="insight-chart-title">
                  {t("settings.vaultHealthBrokenWiki")} (
                  {healthReport.brokenWiki.length})
                </div>
                {healthReport.brokenWiki.length === 0 ? (
                  <p className="muted" style={{ fontSize: "0.8rem" }}>
                    —
                  </p>
                ) : (
                  <ul className="session-log-list">
                    {healthReport.brokenWiki.slice(0, 40).map((issue, i) => (
                      <li
                        key={`brokenWiki:${i}`}
                        className="session-log-item"
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "0.35rem",
                          alignItems: "center",
                        }}
                      >
                        {issue.notePath && onOpenNote ? (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{
                              padding: "0.1rem 0.35rem",
                              fontSize: "0.75rem",
                            }}
                            onClick={() => onOpenNote(issue.notePath!)}
                          >
                            {issue.notePath}
                          </button>
                        ) : null}
                        <span className="mono muted">{issue.detail}</span>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{
                            padding: "0.1rem 0.35rem",
                            fontSize: "0.75rem",
                          }}
                          disabled={healthBusy}
                          onClick={() => void createStubForIssue(issue)}
                        >
                          {t("settings.vaultHealthCreateStub")}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div style={{ marginBottom: "0.65rem" }}>
                <div className="insight-chart-title">
                  {t("settings.vaultHealthOrphanMedia")} (
                  {healthReport.orphanMedia.length})
                </div>
                {healthReport.orphanMedia.length === 0 ? (
                  <p className="muted" style={{ fontSize: "0.8rem" }}>
                    —
                  </p>
                ) : (
                  <ul className="session-log-list">
                    {healthReport.orphanMedia.slice(0, 40).map((issue, i) => (
                      <li
                        key={`orphanMedia:${i}`}
                        className="session-log-item"
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "0.35rem",
                          alignItems: "center",
                        }}
                      >
                        <span className="mono muted">{issue.detail}</span>
                        {vaultPath ? (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{
                              padding: "0.1rem 0.35rem",
                              fontSize: "0.75rem",
                            }}
                            disabled={healthBusy}
                            onClick={() => {
                              void revealPath(
                                absVaultPath(vaultPath, issue.detail),
                              ).catch((err) =>
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : String(err),
                                ),
                              );
                            }}
                          >
                            {t("settings.vaultHealthReveal")}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{
                            padding: "0.1rem 0.35rem",
                            fontSize: "0.75rem",
                          }}
                          disabled={healthBusy}
                          onClick={() => void trashOrphanMedia(issue.detail)}
                        >
                          {t("common.trash")}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div style={{ marginBottom: "0.65rem" }}>
                <div className="insight-chart-title">
                  {t("settings.vaultHealthDuplicateDaily")} (
                  {healthReport.duplicateDaily.length})
                </div>
                {healthReport.duplicateDaily.length === 0 ? (
                  <p className="muted" style={{ fontSize: "0.8rem" }}>
                    —
                  </p>
                ) : (
                  <ul className="session-log-list">
                    {healthReport.duplicateDaily.slice(0, 40).map((issue, i) => {
                      const paths = issue.paths ?? [];
                      return (
                        <li
                          key={`duplicateDaily:${i}`}
                          className="session-log-item"
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "0.3rem",
                            alignItems: "flex-start",
                          }}
                        >
                          <span className="mono muted">{issue.detail}</span>
                          <div
                            className="sync-row"
                            style={{ flexWrap: "wrap", gap: "0.3rem" }}
                          >
                            {paths.map((path) =>
                              onOpenNote ? (
                                <button
                                  key={path}
                                  type="button"
                                  className="btn btn-ghost"
                                  style={{
                                    padding: "0.1rem 0.35rem",
                                    fontSize: "0.75rem",
                                  }}
                                  onClick={() => onOpenNote(path)}
                                >
                                  {path}
                                </button>
                              ) : (
                                <span
                                  key={path}
                                  className="mono muted"
                                  style={{ fontSize: "0.75rem" }}
                                >
                                  {path}
                                </span>
                              ),
                            )}
                            {paths.length > 1 ? (
                              <button
                                type="button"
                                className="btn btn-ghost"
                                style={{
                                  padding: "0.1rem 0.35rem",
                                  fontSize: "0.75rem",
                                }}
                                disabled={healthBusy}
                                onClick={() => void trashDailyExtras(issue)}
                              >
                                {t("settings.vaultHealthTrashExtras")}
                              </button>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
        )}

        {show("updates") && (
        <section className="sync-card" data-settings-section="updates">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("updates")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.updates")}</div>
          <p className="sync-help muted">{t("settings.updatesHelp")}</p>
          <label className="meta-field" style={{ display: "block", marginTop: "0.55rem" }}>
            <span className="meta-label">{t("settings.updatesRepo")}</span>
            <input
              className="field mono"
              value={releasesRepo}
              onChange={(e) => setReleasesRepo(e.target.value)}
              placeholder="owner/repo"
              spellCheck={false}
            />
          </label>
          <div className="sync-row" style={{ marginTop: "0.55rem", gap: "0.4rem" }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                void setGithubReleasesRepo(releasesRepo.trim() || null)
                  .then(() => setOkMsg(t("settings.updatesRepoSaved")))
                  .catch((err) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            >
              {t("common.save")}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={updateBusy || !releasesRepo.trim()}
              onClick={() => {
                setUpdateBusy(true);
                setUpdateInfo(null);
                setError(null);
                void checkGithubRelease(releasesRepo.trim())
                  .then((info) => {
                    setUpdateInfo(info);
                    const latest = info.tagName.replace(/^v/i, "");
                    const current = (appVersion ?? "0.0.0").replace(/^v/i, "");
                    if (compareSemver(latest, current) > 0) {
                      setOkMsg(
                        t("settings.updatesAvailable", {
                          version: info.tagName,
                        }),
                      );
                    } else {
                      setOkMsg(t("settings.updatesCurrent"));
                    }
                  })
                  .catch((err) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  )
                  .finally(() => setUpdateBusy(false));
              }}
            >
              {updateBusy
                ? t("settings.updatesChecking")
                : t("settings.updatesCheck")}
            </button>
          </div>
          {updateInfo?.htmlUrl ? (
            <p className="sync-help" style={{ marginTop: "0.55rem" }}>
              <a href={updateInfo.htmlUrl} target="_blank" rel="noreferrer">
                {updateInfo.name || updateInfo.tagName}
              </a>
            </p>
          ) : null}
        </section>
        )}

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
