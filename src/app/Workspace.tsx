import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { sendNotification } from "@tauri-apps/plugin-notification";
import {
  ArrowLeftRight,
  ArrowUpDown,
  Calendar,
  FilePlus,
  FileText,
  FolderOpen,
  FolderPlus,
  Images,
  ListFilter,
  LogOut,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  Timer,
  Trash2,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useTranslation } from "react-i18next";
import {
  CanvasBoard,
  emptyCanvasDoc,
  hasCanvasFence,
  replaceCanvasFence,
} from "../canvas";
import { CommandOverlay, type CommandOverlayHandle } from "../commands";
import "../commands/commands.css";
import {
  loadUserRecipes,
  mergeRecipes,
  type AssistRecipe,
} from "../assist";
import { NoteEditor } from "../editor/NoteEditor";
import {
  exportNoteAsDocx,
  exportNoteAsHtml,
  printNoteAsPdf,
} from "../editor/exportNote";
import {
  startReadAloud,
  stopReadAloud,
} from "../tts/ReadAloudBar";
import { readAloudPlayer } from "../tts/player";
import { githubSync } from "../sync/api";
import { dailyNotePath } from "../calendar/dailyNote";
import { dayKey } from "../calendar/dates";
import { CalendarView } from "../calendar/CalendarView";
import {
  weeklyNotePath,
  weeklyNotePathForDate,
} from "../calendar/weeklyNote";
import type { EventItem } from "../events/types";
import {
  FocusPanel,
  getFocusControl,
  markLinkedTaskDone,
  type FocusLaunch,
} from "../focus";
import {
  dropEmptyEventLine,
  findCalendarEvents,
  preferExactTitle,
} from "../events/match";
import { setEventOnLine } from "../events/parse";
import {
  appendDailyEvent,
  updateEventAtLine,
  type DailyEventWriteApi,
} from "../calendar/dailyEventWrite";
import type {
  CreateBlockPayload,
  UpdateBlockPayload,
} from "../calendar/TimeGrid";
import { dueIsoToDate, setDueOnLine } from "../tasks/parse";
import type { RecurrenceFreq } from "../tasks/types";
import {
  BoardView,
  boardCardsToCalendarTasks,
  findDoneColumnId,
  moveCard,
  readTaskBoard,
  writeTaskBoard,
  type TaskBoard,
  type TaskBoardCard,
} from "../board";
import { collectCardsFromDocs, ReviewPanel } from "../cards";
import { durationMsFromArgs } from "../commands/tools";
import { InsightView } from "../insight/InsightView";
import { MediaLibrary } from "../media/MediaLibrary";
import { BrandMark } from "../ui/BrandMark";
import { IconBtn } from "../ui/IconBtn";
import {
  emptySearchCorpus,
  emptyVaultIndex,
  mergeTagAcrossVault,
  patchVaultData,
  renameTagAcrossVault,
  tagKey,
  appendBacklink,
  bodiesFromCorpus,
  notePathToWikiStem,
  wikiTargetToPath,
  wrapUnlinkedInMarkdown,
  type UnlinkedHit,
  type VaultCache,
} from "../meta";
import type { VaultIndex } from "../meta/types";
import { QuickOpen } from "../search/QuickOpen";
import { SearchPanel } from "../search/SearchPanel";
import type { SearchCorpus } from "../search/types";
import {
  cancelAutoSync,
  scheduleAutoSync,
  setAutoSyncEnabled,
  setAutoSyncListener,
  type AutoSyncStatus,
} from "../sync/autoSync";
import {
  isSyncConflictError,
} from "../sync/conflict";
import { SyncPanel } from "../sync/SyncPanel";
import { getVersion } from "@tauri-apps/api/app";
import changelogMd from "../../CHANGELOG.md?raw";
import {
  getAppConfig,
  setBriefPrefs,
  setLastSeenVersion,
  setTrayTooltip,
} from "./config";
import { parseChangelog, sectionsSince } from "./changelog";
import { MorningBrief } from "./MorningBrief";
import { SettingsPanel } from "./SettingsPanel";
import { useVaultBackupScheduler } from "./useVaultBackupScheduler";
import { WhatsNewModal } from "./WhatsNewModal";
import { SpaceEditModal, type SpaceEditPatch } from "./SpaceEditModal";
import {
  findPerspectiveBySlot,
  normalizePerspectiveMainMode,
  normalizeShortcutSlot,
  normalizeSpaceAccent,
  normalizeSpaceIcon,
  spaceIconComponent,
  withUniqueShortcutSlot,
} from "./spaces";
import type { ChangelogSection } from "./changelog";
import {
  checkAndNotifyTasks,
  resetNotificationDedupe,
  setQuietHours,
  startNotificationOpenListener,
  startTaskNotificationLoop,
} from "../tasks/notifications";
import { openTasks } from "../tasks/filters";
import { dueUrgency } from "../tasks/parse";
import {
  buildFolderRollups,
  buildTagRollups,
  noteUnderFolder,
  type ProjectRollup,
} from "../tasks/rollup";
import { upcomingIncomplete } from "../tasks/scan";
import { TaskInbox } from "../tasks/TaskInbox";
import type { TaskItem } from "../tasks/types";
import { UpcomingStrip } from "../tasks/UpcomingStrip";
import { ToolbarMenu } from "../ui/ToolbarMenu";
import { useDialog } from "../ui/useDialog";
import { NoteTree } from "./NoteTree";
import { absVaultPath, revealLabel, revealPath } from "./reveal";
import { ShortcutsHelp } from "./ShortcutsHelp";
import { TrashPanel } from "./TrashPanel";
import { VaultSwitcher } from "./VaultSwitcher";
import { modKey } from "./shortcuts";
import {
  closeVault,
  defaultInboxPath,
  localVault,
  quickCapture,
  readSettings,
  recoveredFiles,
  readCrashLog,
  takePendingCrash,
  patchSettings,
  type CrashReport,
  type QuickCaptureResult,
} from "../vault/api";
import {
  appendFiledBlock,
  extractInboxChunk,
  inboxWikiStem,
} from "./inboxFile";
import { folderAncestorPaths } from "../vault/breadcrumb";
import { createSaveCoordinator, type SaveCoordinator } from "./saveCoordinator";
import { registerQuitFlush } from "./flushOnQuit";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { useStableCallback } from "./useStableCallback";
import { perspectiveSlotFromKey } from "./slotShortcut";
import { viewShortcut } from "./viewShortcut";
import { SIDEBAR_DEFAULT, clampSidebarWidth, sidebarWidthForKey } from "./sidebarSize";
import { Toast } from "../ui/Toast";
import { NewsView } from "../news/NewsView";
import { recordProfileSignal } from "../profile/api";
import { ClipPreview } from "../clip/ClipPreview";
import { READ_LATER_QUERY, clipClipboardUrl, clipFetch, clipSave, type Clip } from "../clip/api";
import { diskChangeAction, mergeChangedPaths } from "./diskChange";
import {
  buildNoteTree,
  collectFolderPaths,
  filterTree,
  joinFolder,
} from "../vault/tree";
import {
  DEFAULT_NOTE_TEMPLATE,
  normalizeEditorViewMode,
  normalizeFontSize,
  normalizeNoteTemplates,
  type NoteTemplateEntry,
  type Perspective,
  type SavedSearch,
  normalizeNoteSort,
  normalizeSaveDebounceMs,
  normalizeTabWidth,
  type EditorViewMode,
  type NoteEntry,
  type NoteSort,
} from "../vault/types";

function normPath(p: string): string {
  return p.replace(/\\/g, "/");
}

function eventTouchesNote(
  paths: string[],
  vaultPath: string,
  notePath: string,
): boolean {
  const noteAbs = normPath(`${vaultPath.replace(/[/\\]+$/, "")}/${notePath}`);
  const noteSuffix = `/${normPath(notePath)}`;
  return paths.some((raw) => {
    const p = normPath(raw);
    return p === noteAbs || p.endsWith(noteSuffix);
  });
}

type Props = {
  vaultPath: string;
  onCloseVault: () => void;
  onSwitchVault: (path: string) => void;
};

type MainMode =
  | "note"
  | "brief"
  | "insight"
  | "library"
  | "calendar"
  | "focus"
  | "sync"
  | "settings"
  | "trash"
  | "board"
  | "review"
  | "news";

export function Workspace({
  vaultPath,
  onCloseVault,
  onSwitchVault,
}: Props) {
  const { t } = useTranslation();
  const { prompt, confirm, confirmWithCheck, dialog } = useDialog();
  useVaultBackupScheduler(Boolean(vaultPath));
  const [notes, setNotes] = useState<NoteEntry[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [index, setIndex] = useState<VaultIndex>(emptyVaultIndex);
  const [corpus, setCorpus] = useState<SearchCorpus>(emptySearchCorpus);
  const [filter, setFilter] = useState("");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [selectedFolderPath, setSelectedFolderPath] = useState<string | null>(
    null,
  );
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    () => new Set(),
  );
  const [activePath, setActivePath] = useState<string | null>(null);
  /** In-session note trail (browser-like back/forward). */
  const [navStack, setNavStack] = useState<string[]>([]);
  const [navIndex, setNavIndex] = useState(-1);
  const [content, setContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [crash, setCrash] = useState<CrashReport | null>(null);
  const [upcoming, setUpcoming] = useState<TaskItem[]>([]);
  const [allTasks, setAllTasks] = useState<TaskItem[]>([]);
  const [allEvents, setAllEvents] = useState<EventItem[]>([]);
  const [taskBoard, setTaskBoard] = useState<TaskBoard | null>(null);
  const [boardCompleteToDone, setBoardCompleteToDone] = useState(false);
  const [mainMode, setMainMode] = useState<MainMode>("note");
  const [settingsFocusSection, setSettingsFocusSection] = useState<
    string | null
  >(null);
  const [focusLaunch, setFocusLaunch] = useState<FocusLaunch | null>(null);
  const [mediaRefreshToken, setMediaRefreshToken] = useState(0);
  const [autoSyncOnSave, setAutoSyncOnSave] = useState(false);
  const [noteTemplate, setNoteTemplate] = useState(DEFAULT_NOTE_TEMPLATE);
  const [noteTemplates, setNoteTemplates] = useState<NoteTemplateEntry[]>([
    { id: "default", name: "Default", body: DEFAULT_NOTE_TEMPLATE },
  ]);
  const [defaultNoteTemplateId, setDefaultNoteTemplateId] =
    useState("default");
  const [pinnedNotes, setPinnedNotes] = useState<string[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const [perspectives, setPerspectives] = useState<Perspective[]>([]);
  const [activePerspectiveId, setActivePerspectiveId] = useState<string | null>(
    null,
  );
  const [spaceMenuOpen, setSpaceMenuOpen] = useState(false);
  const [editingPerspective, setEditingPerspective] =
    useState<Perspective | null>(null);
  const [lastSearchQuery, setLastSearchQuery] = useState("");
  const [gitUserName, setGitUserName] = useState("");
  const [gitUserEmail, setGitUserEmail] = useState("");
  const [noteSort, setNoteSort] = useState<NoteSort>("modified");
  const [editorViewMode, setEditorViewMode] =
    useState<EditorViewMode>("split");
  const [readableMode, setReadableMode] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [zenTypewriter, setZenTypewriter] = useState(true);
  const [assistRecipes, setAssistRecipes] = useState<AssistRecipe[]>([]);
  const [boardOpen, setBoardOpen] = useState(false);
  const [fontSize, setFontSize] = useState(13.5);
  const [tabWidth, setTabWidth] = useState(2);
  const [saveDebounceMs, setSaveDebounceMs] = useState(500);
  const [editorSpellcheck, setEditorSpellcheck] = useState(true);
  const [inboxPath, setInboxPath] = useState("Inbox.md");
  const [whatsNewSections, setWhatsNewSections] = useState<
    ChangelogSection[] | null
  >(null);
  const [whatsNewVersion, setWhatsNewVersion] = useState("1.0.0");
  const [autoSyncStatus, setAutoSyncStatus] = useState<AutoSyncStatus>({
    kind: "idle",
  });
  const [quickOpenOpen, setQuickOpenOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [inboxScope, setInboxScope] = useState<
    | null
    | { kind: "folder"; path: string }
    | { kind: "tag"; key: string; label: string }
  >(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [assistOpenRequest, setAssistOpenRequest] = useState(0);
  const [commandPtt, setCommandPtt] = useState(false);
  const commandOverlayRef = useRef<CommandOverlayHandle | null>(null);
  const commandPttHeld = useRef(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState("");
  const [uiLocale, setUiLocale] = useState("en");
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [okMsg, setOkMsgState] = useState<string | null>(null);
  const okTimerRef = useRef<number | null>(null);
  /** Show a success message; one shared timer, so a newer message is never
   * hidden early by an older message's timeout (#58). */
  const setOkMsg = useCallback((msg: string | null, ms = 3000) => {
    if (okTimerRef.current) window.clearTimeout(okTimerRef.current);
    okTimerRef.current = null;
    setOkMsgState(msg);
    if (msg) okTimerRef.current = window.setTimeout(() => setOkMsgState(null), ms);
  }, []);
  const [revealLine, setRevealLine] = useState<number | null>(null);
  const saveTimer = useRef<number | null>(null);
  const filterInputRef = useRef<HTMLInputElement | null>(null);
  const contentRef = useRef(content);
  const activePathRef = useRef(activePath);
  const dirtyRef = useRef(dirty);
  const autoSyncOnSaveRef = useRef(autoSyncOnSave);
  const saveDebounceMsRef = useRef(saveDebounceMs);
  /** Last text this app wrote per note path; disk echoes of it are ignored (#46). */
  const lastWrittenRef = useRef(new Map<string, string>());
  const lastNoteTimerRef = useRef<number | null>(null);
  // Sidebar visibility and width (#68): per-device UI preferences.
  const [sidebarHidden, setSidebarHidden] = useState(() => {
    try {
      return localStorage.getItem("fmn-sidebar-hidden") === "1";
    } catch {
      return false;
    }
  });
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      return clampSidebarWidth(Number(localStorage.getItem("fmn-sidebar-width") ?? SIDEBAR_DEFAULT));
    } catch {
      return SIDEBAR_DEFAULT;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("fmn-sidebar-hidden", sidebarHidden ? "1" : "0");
      localStorage.setItem("fmn-sidebar-width", String(sidebarWidth));
    } catch {
      /* storage unavailable: keep in memory only */
    }
  }, [sidebarHidden, sidebarWidth]);
  const sidebarDrag = useRef<{ startX: number; startWidth: number } | null>(null);
  const readErrorsShownRef = useRef("");
  /** Replace the editor with what's on disk (refs updated synchronously). */
  const showDiskText = (text: string) => {
    contentRef.current = text;
    dirtyRef.current = false;
    setContent(text);
    setDirty(false);
  };
  const diskConflictOpenRef = useRef(false);
  const suppressDiskConflictForRef = useRef<string | null>(null);
  const vaultPathRef = useRef(vaultPath);
  const confirmRef = useRef(confirm);
  const vaultCacheRef = useRef<VaultCache>(new Map());
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const eventsRef = useRef(allEvents);
  eventsRef.current = allEvents;

  const navStackRef = useRef(navStack);
  const navIndexRef = useRef(navIndex);
  navStackRef.current = navStack;
  navIndexRef.current = navIndex;

  contentRef.current = content;
  activePathRef.current = activePath;
  dirtyRef.current = dirty;
  autoSyncOnSaveRef.current = autoSyncOnSave;
  saveDebounceMsRef.current = saveDebounceMs;
  vaultPathRef.current = vaultPath;
  confirmRef.current = confirm;

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--editor-font-size",
      `${fontSize}px`,
    );
  }, [fontSize]);

  useEffect(() => {
    void (async () => {
      try {
        const [cfg, version] = await Promise.all([
          getAppConfig(),
          getVersion().catch(() => "1.0.0"),
        ]);
        setEditorSpellcheck(cfg.editorSpellcheck !== false);
        setWhatsNewVersion(version);
        const sections = parseChangelog(changelogMd);
        if (!cfg.lastSeenVersion || cfg.lastSeenVersion !== version) {
          setWhatsNewSections(sectionsSince(sections, cfg.lastSeenVersion, version));
        }
      } catch {
        /* ignore */
      }
    })();
  }, []);

  // Tray tooltip parity: overdue count when Focus is not owning the tray.
  useEffect(() => {
    if (mainMode === "focus") return;
    const brand = t("common.brand");
    const overdue = allTasks.filter(
      (task) =>
        !task.checked &&
        dueUrgency(task.due, undefined, task.dueIso) === "overdue",
    ).length;
    const tip =
      overdue > 0
        ? t("tray.overdueTooltip", { brand, count: overdue })
        : brand;
    void setTrayTooltip(tip);
  }, [allTasks, mainMode, t]);

  const refreshIndex = useCallback(
    async (
      entries?: NoteEntry[],
      opts?: {
        forcePaths?: Set<string>;
        contentOverrides?: Map<string, string>;
      },
    ) => {
      try {
        const list = entries ?? notesRef.current;
        const data = await patchVaultData(list, vaultCacheRef.current, opts);
        setIndex(data.index);
        setCorpus(data.corpus);
        setAllTasks(data.tasks);
        setAllEvents(data.events);
        setUpcoming(upcomingIncomplete(data.tasks));
        // Report unreadable notes once per distinct set, not on every save (#54).
        const key = data.readErrors.join("\n");
        if (key && key !== readErrorsShownRef.current) {
          setError(
            t("vault.notesUnreadable", {
              count: data.readErrors.length,
              paths: data.readErrors.slice(0, 3).join(", "),
            }),
          );
        }
        readErrorsShownRef.current = key;
      } catch (err) {
        // Keep the previous index, but say so instead of failing silently.
        setError(
          t("vault.indexFailed", {
            error: err instanceof Error ? err.message : String(err),
          }),
        );
      }
    },
    [t],
  );

  const refreshUpcoming = useCallback(async () => {
    await refreshIndex();
  }, [refreshIndex]);

  const calendarTasks = useMemo(() => {
    if (!taskBoard) return allTasks;
    const extras = boardCardsToCalendarTasks(taskBoard, allTasks);
    return extras.length ? [...allTasks, ...extras] : allTasks;
  }, [allTasks, taskBoard]);

  const applyBoardCompleteToDone = useCallback(
    async (tasks: TaskItem[], board: TaskBoard | null) => {
      if (!boardCompleteToDone || !board) return;
      const doneId = findDoneColumnId(board);
      if (!doneId) return;
      let next = board;
      let changed = false;
      for (const card of board.cards) {
        if (card.archived || !card.notePath || !card.taskRef) continue;
        if (card.columnId === doneId) continue;
        const task = tasks.find(
          (t) =>
            t.notePath === card.notePath &&
            t.lineIndex === card.taskRef!.lineIndex &&
            t.checked,
        );
        if (!task) continue;
        next = moveCard(next, card.id, doneId);
        changed = true;
      }
      if (!changed) return;
      setTaskBoard(next);
      try {
        await writeTaskBoard(next);
      } catch {
        /* keep local */
      }
    },
    [boardCompleteToDone],
  );

  useEffect(() => {
    void applyBoardCompleteToDone(allTasks, taskBoard);
  }, [allTasks, taskBoard, applyBoardCompleteToDone]);

  useEffect(() => {
    if (mainMode !== "board") return;
    void readSettings()
      .then((s) => setBoardCompleteToDone(s.boardCompleteToDone === true))
      .catch(() => {});
  }, [mainMode]);

  const handleBoardSetCardDue = useCallback(
    async (card: TaskBoardCard, dueIso: string | null) => {
      const nextCard: TaskBoardCard = {
        ...card,
        dueIso: dueIso ?? undefined,
      };
      if (card.notePath && card.taskRef) {
        const body = await localVault.readNote(card.notePath);
        const next = setDueOnLine(body, card.taskRef.lineIndex, dueIso);
        if (next !== body) {
          await localVault.writeNote(card.notePath, next);
          await refreshUpcoming();
        }
      }
      return nextCard;
    },
    [refreshUpcoming],
  );

  const refreshNotes = useCallback(
    async (
      preferPath?: string | null,
      opts?: { forcePaths?: Set<string> },
    ) => {
      const [list, folderList] = await Promise.all([
        localVault.listNotes(),
        localVault.listFolders(),
      ]);
      setNotes(list);
      setFolders(folderList);
      await refreshIndex(list, opts);
      const preferred =
        preferPath && list.some((n) => n.path === preferPath)
          ? preferPath
          : list[0]?.path ?? null;
      return preferred;
    },
    [refreshIndex],
  );

  const openNote = useCallback(
    async (
      path: string,
      opts?: { line?: number; fromNav?: boolean },
    ) => {
      const text = await localVault.readNote(path);
      setActivePath(path);
      setContent(text);
      setDirty(false);
      setMainMode("note");
      setBoardOpen(false);
      setRevealLine(opts?.line ?? null);
      suppressDiskConflictForRef.current = null;
      if (!opts?.fromNav) {
        const prev = navStackRef.current;
        const idx = navIndexRef.current;
        let next = prev.slice(0, Math.max(0, idx + 1));
        if (next.length === 0 || next[next.length - 1] !== path) {
          next = [...next, path];
        }
        if (next.length > 50) next = next.slice(next.length - 50);
        setNavStack(next);
        setNavIndex(next.length - 1);
        navStackRef.current = next;
        navIndexRef.current = next.length - 1;
      }
      // Debounced: clicking through notes shouldn't rewrite settings each time (#48).
      if (lastNoteTimerRef.current) window.clearTimeout(lastNoteTimerRef.current);
      lastNoteTimerRef.current = window.setTimeout(() => {
        lastNoteTimerRef.current = null;
        void patchSettings({ lastNote: path }).catch(() => {
          /* best effort: only restores the last open note */
        });
      }, 1500);
    },
    [],
  );

  const goNav = useCallback(
    async (delta: number) => {
      const nextIdx = navIndexRef.current + delta;
      const stack = navStackRef.current;
      if (nextIdx < 0 || nextIdx >= stack.length) return;
      const path = stack[nextIdx];
      await persistRef.current();
      setNavIndex(nextIdx);
      navIndexRef.current = nextIdx;
      await openNote(path, { fromNav: true });
    },
    [openNote],
  );
  const goNavRef = useRef(goNav);
  goNavRef.current = goNav;

  const handleAutoSyncChange = useCallback(async (enabled: boolean) => {
    setAutoSyncOnSave(enabled);
    setAutoSyncEnabled(enabled);
    await patchSettings({
      autoSyncOnSave: enabled,
    });
  }, []);

  const handleNoteTemplateChange = useCallback(async (template: string) => {
    const next = template.trim() ? template : DEFAULT_NOTE_TEMPLATE;
    setNoteTemplate(next);
    const settings = await readSettings();
    const normalized = normalizeNoteTemplates(settings);
    const templates = normalized.templates.map((t) =>
      t.id === normalized.defaultId ? { ...t, body: next } : t,
    );
    setNoteTemplates(templates);
    setDefaultNoteTemplateId(normalized.defaultId);
    await patchSettings({
      noteTemplate: next,
      noteTemplates: templates,
      defaultNoteTemplateId: normalized.defaultId,
    });
  }, []);

  const handleNoteTemplatesChange = useCallback(
    async (templates: NoteTemplateEntry[], defaultId: string) => {
      const safe =
        templates.length > 0
          ? templates
          : [{ id: "default", name: "Default", body: DEFAULT_NOTE_TEMPLATE }];
      const def =
        safe.find((t) => t.id === defaultId)?.id ?? safe[0]!.id;
      setNoteTemplates(safe);
      setDefaultNoteTemplateId(def);
      setNoteTemplate(
        safe.find((t) => t.id === def)?.body ?? DEFAULT_NOTE_TEMPLATE,
      );
      await patchSettings({
        noteTemplates: safe,
        defaultNoteTemplateId: def,
        noteTemplate:
          safe.find((t) => t.id === def)?.body ?? DEFAULT_NOTE_TEMPLATE,
      });
    },
    [],
  );

  const togglePinnedNote = useCallback(async (path: string) => {
    const settings = await readSettings();
    const current = settings.pinnedNotes ?? [];
    const next = current.includes(path)
      ? current.filter((p) => p !== path)
      : [...current, path];
    setPinnedNotes(next);
    await patchSettings({ pinnedNotes: next });
  }, []);

  const persistSavedSearches = useCallback(async (next: SavedSearch[]) => {
    setSavedSearches(next);
    await patchSettings({ savedSearches: next });
  }, []);

  const persistPerspectives = useCallback(
    async (next: Perspective[], activeId: string | null) => {
      setPerspectives(next);
      setActivePerspectiveId(activeId);
      await patchSettings({
        perspectives: next,
        activePerspectiveId: activeId,
      });
    },
    [],
  );

  const openSavedSearch = useCallback((query: string) => {
    setSearchInitialQuery(query);
    setLastSearchQuery(query);
    setSearchOpen(true);
  }, []);

  const saveSearchPreset = useCallback(
    async (query: string) => {
      const name = await prompt(t("search.saveSearchName"), query.slice(0, 40));
      if (!name?.trim()) return;
      const entry: SavedSearch = {
        id: `search-${Date.now()}`,
        name: name.trim(),
        query: query.trim(),
      };
      await persistSavedSearches([...savedSearches, entry]);
      setOkMsg(t("search.searchSaved"), 2200);
    },
    [persistSavedSearches, prompt, savedSearches, t],
  );

  const applyPerspective = useCallback(
    async (p: Perspective) => {
      setFilter(p.filter ?? "");
      setTagFilter(p.tagFilter ?? null);
      setCategoryFilter(p.categoryFilter ?? null);
      const folder = p.selectedFolderPath ?? null;
      if (folder && !folders.includes(folder)) {
        setSelectedFolderPath(null);
      } else {
        setSelectedFolderPath(folder);
      }
      const expanded = (p.expandedFolders ?? []).filter(
        (f) => folders.includes(f) || f === folder,
      );
      setExpandedFolders(new Set(expanded));
      const mode = normalizePerspectiveMainMode(p.mainMode);
      if (mode) setMainMode(mode);
      setSpaceMenuOpen(false);
      await persistPerspectives(perspectives, p.id);
    },
    [folders, persistPerspectives, perspectives],
  );

  const applyPerspectiveRef = useRef(applyPerspective);
  applyPerspectiveRef.current = applyPerspective;
  const perspectivesRef = useRef(perspectives);
  perspectivesRef.current = perspectives;

  const updatePerspective = useCallback(
    async (id: string, patch: SpaceEditPatch) => {
      const prevHolder =
        patch.shortcutSlot != null
          ? perspectives.find(
              (p) => p.id !== id && p.shortcutSlot === patch.shortcutSlot,
            )
          : undefined;
      const merged = perspectives.map((p) =>
        p.id === id
          ? {
              ...p,
              name: patch.name,
              accent: patch.accent,
              icon: patch.icon,
              mainMode: patch.mainMode ?? null,
            }
          : p,
      );
      const next = withUniqueShortcutSlot(merged, id, patch.shortcutSlot);
      await persistPerspectives(next, activePerspectiveId);
      setEditingPerspective(null);
      if (prevHolder && patch.shortcutSlot != null) {
        setOkMsg(
          t("org.spaceSlotTaken", {
            name: prevHolder.name,
            slot: patch.shortcutSlot,
          }),
          2800,
        );
      } else {
        setOkMsg(t("org.perspectiveSaved"), 2200);
      }
    },
    [activePerspectiveId, persistPerspectives, perspectives, t],
  );

  const saveCurrentPerspective = useCallback(async () => {
    const name = await prompt(t("org.perspectiveName"), t("org.newPerspective"));
    if (!name?.trim()) return;
    const entry: Perspective = {
      id: `persp-${Date.now()}`,
      name: name.trim(),
      filter,
      tagFilter,
      categoryFilter,
      selectedFolderPath,
      expandedFolders: [...expandedFolders],
      mainMode,
      accent: null,
      icon: null,
      shortcutSlot: null,
    };
    await persistPerspectives([...perspectives, entry], entry.id);
    setOkMsg(t("org.perspectiveSaved"), 2200);
  }, [
    categoryFilter,
    expandedFolders,
    filter,
    mainMode,
    persistPerspectives,
    perspectives,
    prompt,
    selectedFolderPath,
    t,
    tagFilter,
  ]);

  const handleGitIdentityChange = useCallback(
    async (name: string, email: string) => {
      const nextName = name.trim();
      const nextEmail = email.trim();
      setGitUserName(nextName);
      setGitUserEmail(nextEmail);
      await patchSettings({
        gitUserName: nextName || null,
        gitUserEmail: nextEmail || null,
      });
    },
    [],
  );

  const handleNoteSortChange = useCallback((sort: NoteSort) => {
    setNoteSort(sort);
    void (async () => {
      try {
        await patchSettings({
          noteSort: sort,
        });
      } catch {
        /* keep UI sort even if persist fails */
      }
    })();
  }, []);

  const handleViewModeChange = useCallback((mode: EditorViewMode) => {
    setEditorViewMode(mode);
    if (mode !== "preview") {
      setReadableMode(false);
    }
    void (async () => {
      try {
        await patchSettings({
          editorViewMode: mode,
          ...(mode !== "preview" ? { readableMode: false } : {}),
        });
      } catch {
        /* keep UI mode even if persist fails */
      }
    })();
  }, []);

  const handleReadableChange = useCallback((enabled: boolean) => {
    if (enabled) {
      setEditorViewMode("preview");
      setReadableMode(true);
      void (async () => {
        try {
          await patchSettings({
            editorViewMode: "preview",
            readableMode: true,
          });
        } catch {
          /* keep UI even if persist fails */
        }
      })();
      return;
    }
    setReadableMode(false);
    void (async () => {
      try {
        await patchSettings({
          readableMode: false,
        });
      } catch {
        /* keep UI even if persist fails */
      }
    })();
  }, []);

  const handleZenChange = useCallback((enabled: boolean) => {
    if (enabled) {
      setZenMode(true);
      setEditorViewMode((prev) => {
        if (prev === "split") return "edit";
        return prev;
      });
      void (async () => {
        try {
          const settings = await readSettings();
          const typewriter =
            settings.zenTypewriter == null
              ? true
              : settings.zenTypewriter === true;
          setZenTypewriter(typewriter);
          const currentView = normalizeEditorViewMode(settings.editorViewMode);
          await patchSettings({
            zenMode: true,
            zenTypewriter: typewriter,
            editorViewMode: currentView === "split" ? "edit" : currentView,
          });
        } catch {
          /* keep UI even if persist fails */
        }
      })();
      return;
    }
    setZenMode(false);
    void (async () => {
      try {
        await patchSettings({
          zenMode: false,
        });
      } catch {
        /* keep UI even if persist fails */
      }
    })();
  }, []);

  const handleZenTypewriterChange = useCallback((enabled: boolean) => {
    setZenTypewriter(enabled);
    void (async () => {
      try {
        await patchSettings({
          zenTypewriter: enabled,
        });
      } catch {
        /* keep UI even if persist fails */
      }
    })();
  }, []);

  const refreshAssistRecipes = useCallback(async () => {
    try {
      const user = await loadUserRecipes();
      setAssistRecipes(mergeRecipes(t, user));
    } catch {
      setAssistRecipes(mergeRecipes(t, []));
    }
  }, [t]);

  const handleEditorPrefsChange = useCallback(
    async (prefs: {
      fontSize: number;
      tabWidth: number;
      saveDebounceMs: number;
    }) => {
      const nextFont = normalizeFontSize(prefs.fontSize);
      const nextTab = normalizeTabWidth(prefs.tabWidth);
      const nextDebounce = normalizeSaveDebounceMs(prefs.saveDebounceMs);
      setFontSize(nextFont);
      setTabWidth(nextTab);
      setSaveDebounceMs(nextDebounce);
      await patchSettings({
        fontSize: nextFont,
        tabWidth: nextTab,
        saveDebounceMs: nextDebounce,
      });
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const settings = await readSettings();
        if (!cancelled) {
          const enabled = settings.autoSyncOnSave === true;
          setAutoSyncOnSave(enabled);
          setAutoSyncEnabled(enabled);
          {
            const readable = settings.readableMode === true;
            const zen = settings.zenMode === true;
            let view = normalizeEditorViewMode(settings.editorViewMode);
            if (readable) view = "preview";
            else if (zen && view === "split") view = "edit";
            setReadableMode(readable);
            setZenMode(zen);
            setZenTypewriter(
              settings.zenTypewriter == null
                ? true
                : settings.zenTypewriter === true,
            );
            setEditorViewMode(view);
          }
          setNoteSort(normalizeNoteSort(settings.noteSort));
          setFontSize(normalizeFontSize(settings.fontSize));
          setTabWidth(normalizeTabWidth(settings.tabWidth));
          setSaveDebounceMs(normalizeSaveDebounceMs(settings.saveDebounceMs));
          setBoardCompleteToDone(settings.boardCompleteToDone === true);
          const normalized = normalizeNoteTemplates(settings);
          setNoteTemplates(normalized.templates);
          setDefaultNoteTemplateId(normalized.defaultId);
          const defBody =
            normalized.templates.find((x) => x.id === normalized.defaultId)
              ?.body ?? DEFAULT_NOTE_TEMPLATE;
          setNoteTemplate(defBody);
          setInboxPath(defaultInboxPath(settings));
          setPinnedNotes(
            (settings.pinnedNotes ?? []).filter(
              (p): p is string => typeof p === "string" && p.trim().length > 0,
            ),
          );
          setSavedSearches(
            (settings.savedSearches ?? []).filter(
              (s): s is SavedSearch =>
                Boolean(s?.id && s?.name?.trim() && typeof s.query === "string"),
            ),
          );
          setPerspectives(
            (settings.perspectives ?? [])
              .filter(
                (p): p is Perspective =>
                  Boolean(
                    p?.id &&
                      p?.name?.trim() &&
                      Array.isArray(p.expandedFolders),
                  ),
              )
              .map((p) => ({
                ...p,
                accent: normalizeSpaceAccent(p.accent),
                icon: normalizeSpaceIcon(p.icon),
                shortcutSlot: normalizeShortcutSlot(p.shortcutSlot),
                mainMode: normalizePerspectiveMainMode(p.mainMode),
              })),
          );
          setActivePerspectiveId(settings.activePerspectiveId ?? null);
          setGitUserName(settings.gitUserName?.trim() ?? "");
          setGitUserEmail(settings.gitUserEmail?.trim() ?? "");
        }
        try {
          const userRecipes = await loadUserRecipes();
          if (!cancelled) setAssistRecipes(mergeRecipes(t, userRecipes));
        } catch {
          if (!cancelled) setAssistRecipes(mergeRecipes(t, []));
        }
        const preferred = await refreshNotes(settings.lastNote ?? null);
        if (!cancelled) {
          let pending: { vault?: string; path?: string; line?: number } | null =
            null;
          try {
            const raw = sessionStorage.getItem("fmn-pending-note");
            if (raw) {
              pending = JSON.parse(raw) as {
                vault?: string;
                path?: string;
                line?: number;
              };
              sessionStorage.removeItem("fmn-pending-note");
            }
          } catch {
            sessionStorage.removeItem("fmn-pending-note");
          }
          const pendingVault = pending?.vault
            ?.replace(/\\/g, "/")
            .replace(/\/$/, "");
          const here = vaultPath.replace(/\\/g, "/").replace(/\/$/, "");
          if (
            pending?.path &&
            (!pendingVault || pendingVault === here)
          ) {
            await openNote(pending.path, {
              line:
                typeof pending.line === "number" ? pending.line : undefined,
            });
          } else if (preferred) {
            await openNote(preferred);
          }
        }
        if (!cancelled) await refreshUpcoming();
        if (!cancelled) {
          try {
            const board = await readTaskBoard();
            if (!cancelled) setTaskBoard(board);
          } catch {
            /* board optional until opened */
          }
        }
        if (!cancelled) {
          try {
            const cfg = await getAppConfig();
            const today = dayKey(new Date());
            if (
              cfg.briefShowOnOpen !== false &&
              cfg.briefDismissedDay !== today
            ) {
              setMainMode("brief");
            }
          } catch {
            /* ignore brief prefs */
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    })();
    return () => {
      cancelled = true;
      cancelAutoSync();
    };
  }, [openNote, refreshNotes, refreshUpcoming, t, vaultPath]);

  useEffect(() => {
    let debounce: number | null = null;
    // Every path seen during the debounce window, not just the last event's (#46).
    let pending = new Set<string>();
    const unlisten = listen<{ kind: string; paths: string[] }>(
      "vault-changed",
      (event) => {
        if (event.payload?.kind !== "error") {
          pending = mergeChangedPaths(pending, event.payload?.paths ?? []);
        }
        if (debounce) window.clearTimeout(debounce);
        debounce = window.setTimeout(() => {
          const paths = [...pending];
          pending = new Set();
          const forcePaths = new Set<string>();
          const vault = normPath(vaultPathRef.current).replace(/\/$/, "");
          for (const raw of paths) {
            const p = normPath(raw);
            if (p.startsWith(`${vault}/`)) {
              forcePaths.add(p.slice(vault.length + 1));
            }
          }
          void refreshNotes(activePathRef.current, {
            forcePaths: forcePaths.size ? forcePaths : undefined,
          });
          setMediaRefreshToken((n) => n + 1);

          const notePath = activePathRef.current;
          if (!notePath) return;
          if (diskConflictOpenRef.current) return;
          if (!eventTouchesNote(paths, vaultPathRef.current, notePath)) {
            return;
          }

          void (async () => {
            try {
              const text = await localVault.readNote(notePath);
              if (activePathRef.current !== notePath) return;
              // Decide by content, not by a time window (#46).
              const action = diskChangeAction({
                dirty: dirtyRef.current,
                editorText: contentRef.current,
                diskText: text,
                lastWritten: lastWrittenRef.current.get(notePath),
              });
              if (action === "ignore") return;
              if (action === "reload") {
                showDiskText(text);
                return;
              }
              if (suppressDiskConflictForRef.current === notePath) return;
              diskConflictOpenRef.current = true;
              try {
                const reload = await confirmRef.current(
                  t("vault.noteChangedMessage"),
                  {
                    title: t("vault.noteChanged"),
                    confirmLabel: t("common.reload"),
                    cancelLabel: t("vault.keepEditing"),
                  },
                );
                if (activePathRef.current !== notePath) return;
                if (reload) {
                  suppressDiskConflictForRef.current = null;
                  showDiskText(await localVault.readNote(notePath));
                } else {
                  suppressDiskConflictForRef.current = notePath;
                }
              } finally {
                diskConflictOpenRef.current = false;
              }
            } catch (err) {
              setError(err instanceof Error ? err.message : String(err));
            }
          })();
        }, 250);
      },
    );
    return () => {
      void unlisten.then((fn) => fn());
      if (debounce) window.clearTimeout(debounce);
    };
  }, [refreshNotes]);

  useEffect(() => {
    vaultCacheRef.current = new Map();
    let stop: (() => void) | null = null;
    let cancelled = false;
    resetNotificationDedupe();
    void getAppConfig()
      .then((c) => {
        if (cancelled) return;
        setUiLocale(c.uiLocale);
        setQuietHours(c.quietHoursStart, c.quietHoursEnd);
        const ms = Math.max(1, c.notificationPollMinutes || 3) * 60 * 1000;
        stop = startTaskNotificationLoop(ms);
      })
      .catch(() => {
        if (cancelled) return;
        stop = startTaskNotificationLoop();
      });
    return () => {
      cancelled = true;
      stop?.();
      resetNotificationDedupe();
    };
  }, [vaultPath]);

  useEffect(() => {
    const unlisten = listen("reminders-check", () => {
      void checkAndNotifyTasks();
    });
    return () => {
      void unlisten.then((fn) => fn());
    };
  }, []);

  const errMessage = (err: unknown) =>
    err instanceof Error ? err.message : String(err);

  const focusMainWindow = useCallback(async () => {
    try {
      const win = getCurrentWindow();
      await win.show();
      await win.unminimize();
      await win.setFocus();
    } catch {
      /* ignore in non-Tauri contexts */
    }
  }, []);

  const refreshIndexRef = useRef(refreshIndex);
  refreshIndexRef.current = refreshIndex;
  const savesInFlightRef = useRef(0);
  // Serialized saves; only marks the editor clean when it still shows exactly
  // what was written, so keystrokes during a write are never lost (#39).
  const saverRef = useRef<SaveCoordinator | null>(null);
  if (!saverRef.current) {
    saverRef.current = createSaveCoordinator({
      read: () => ({
        path: activePathRef.current,
        text: contentRef.current,
        dirty: dirtyRef.current,
      }),
      write: async (path, text) => {
        lastWrittenRef.current.set(path, text);
        await localVault.writeNote(path, text);
      },
      onSaved: ({ path, text }, current) => {
        if (current) {
          dirtyRef.current = false;
          setDirty(false);
          suppressDiskConflictForRef.current = null;
        }
        void (async () => {
          const list = await localVault.listNotes();
          setNotes(list);
          await refreshIndexRef.current(list, {
            forcePaths: new Set([path]),
            contentOverrides: new Map([[path, text]]),
          });
        })();
        if (autoSyncOnSaveRef.current) {
          scheduleAutoSync();
        }
      },
    });
  }

  const persist = useCallback(async () => {
    savesInFlightRef.current += 1;
    setSaving(true);
    try {
      await saverRef.current!.save();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      savesInFlightRef.current -= 1;
      if (savesInFlightRef.current === 0) setSaving(false);
    }
  }, []);

  const persistRef = useRef(persist);
  persistRef.current = persist;
  const openNoteRef = useRef(openNote);
  openNoteRef.current = openNote;
  const handleNewNoteRef = useRef<() => void>(() => {});
  const handleQuickCaptureRef = useRef<(fromTray?: boolean) => void>(() => {});

  useEffect(() => {
    let stop: (() => void) | undefined;
    void startNotificationOpenListener((target) => {
      void (async () => {
        await focusMainWindow();
        await persistRef.current();
        await openNoteRef.current(target.notePath, {
          line: target.lineIndex ?? undefined,
        });
      })();
    }).then((fn) => {
      stop = fn;
    });
    return () => stop?.();
  }, [focusMainWindow]);
  const handleDailyNoteRef = useRef<(day?: string) => void>(() => {});
  const readableModeRef = useRef(readableMode);
  readableModeRef.current = readableMode;
  const handleReadableChangeRef = useRef<(enabled: boolean) => void>(() => {});
  handleReadableChangeRef.current = handleReadableChange;
  const zenModeRef = useRef(zenMode);
  zenModeRef.current = zenMode;
  const handleZenChangeRef = useRef<(enabled: boolean) => void>(() => {});
  handleZenChangeRef.current = handleZenChange;

  const onContentChange = (value: string) => {
    // Update refs synchronously: a save finishing before the next render must
    // see this keystroke, or it would mark the note clean (#39).
    contentRef.current = value;
    dirtyRef.current = true;
    setContent(value);
    setDirty(true);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void persist();
    }, saveDebounceMsRef.current);
  };

  useEffect(() => {
    // Settings/config that were corrupt on disk were reset to defaults (#43).
    void recoveredFiles()
      .then((files) => {
        if (files.length) {
          setError(t("vault.recoveredCorrupt", { files: files.join(", ") }));
        }
      })
      .catch(() => {
        /* not running in Tauri */
      });
    // Prior-run panic left a crash log (#91).
    void takePendingCrash()
      .then((report) => {
        if (report) setCrash(report);
      })
      .catch(() => {
        /* not running in Tauri */
      });
  }, [t]);

  useEffect(() => {
    setAutoSyncListener(setAutoSyncStatus);
    // Quit (tray, ⌘Q, window close) waits for this flush (#40).
    const unregisterFlush = registerQuitFlush(async () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
      await persistRef.current();
    });
    return () => {
      unregisterFlush();
      setAutoSyncListener(null);
      if (saveTimer.current) {
        // Save instead of dropping a pending debounced write (#40).
        window.clearTimeout(saveTimer.current);
        saveTimer.current = null;
        void persistRef.current();
      }
      cancelAutoSync();
      setAutoSyncEnabled(false);
    };
  }, []);

  useEffect(() => {
    setAutoSyncEnabled(autoSyncOnSave);
  }, [autoSyncOnSave]);

  const syncConflictShownRef = useRef<string | null>(null);
  const [syncConflictSession, setSyncConflictSession] = useState(false);
  useEffect(() => {
    if (autoSyncStatus.kind !== "error") return;
    const raw = autoSyncStatus.message;
    if (!isSyncConflictError(raw)) return;
    if (syncConflictShownRef.current === raw) return;
    syncConflictShownRef.current = raw;
    setSyncConflictSession(true);
    setMainMode("sync");
    setOkMsg(t("sync.conflictOpenTimeline"), 3200);
  }, [autoSyncStatus, t]);

  const noteMatchesFilter = useCallback(
    (n: NoteEntry) => {
      const indexed = index.byPath.get(n.path);
      if (tagFilter) {
        const key = tagKey(tagFilter);
        if (!indexed?.tagKeys.includes(key)) return false;
      }
      if (categoryFilter) {
        if (
          (indexed?.category ?? "").toLowerCase() !==
          categoryFilter.toLowerCase()
        ) {
          return false;
        }
      }
      const q = filter.trim().toLowerCase();
      if (!q) return true;
      const hay = `${n.name} ${n.path} ${(indexed?.tags ?? []).join(" ")} ${
        indexed?.category ?? ""
      }`.toLowerCase();
      return hay.includes(q);
    },
    [filter, index, tagFilter, categoryFilter],
  );

  const tree = useMemo(() => {
    const full = buildNoteTree(notes, folders, noteSort);
    const filtering =
      Boolean(filter.trim()) || Boolean(tagFilter) || Boolean(categoryFilter);
    return filtering ? filterTree(full, noteMatchesFilter) : full;
  }, [
    notes,
    folders,
    noteSort,
    filter,
    tagFilter,
    categoryFilter,
    noteMatchesFilter,
  ]);

  const displayExpanded = useMemo(() => {
    const filtering =
      Boolean(filter.trim()) || Boolean(tagFilter) || Boolean(categoryFilter);
    if (!filtering) return expandedFolders;
    return new Set([...expandedFolders, ...collectFolderPaths(tree)]);
  }, [expandedFolders, tree, filter, tagFilter, categoryFilter]);

  const activeNote = notes.find((n) => n.path === activePath) ?? null;

  const folderRollups = useMemo(
    () => buildFolderRollups(allTasks),
    [allTasks],
  );
  const tagRollups = useMemo(
    () => buildTagRollups(allTasks, index.byPath),
    [allTasks, index.byPath],
  );

  const formatRollupTitle = useCallback(
    (rollup: ProjectRollup) => {
      const parts = [t("tasks.rollupOpen", { count: rollup.open })];
      if (rollup.overdue > 0) {
        parts.push(t("tasks.rollupOverdue", { count: rollup.overdue }));
      }
      if (rollup.nextDueIso) {
        parts.push(t("tasks.rollupNextDue", { iso: rollup.nextDueIso }));
      }
      return parts.join(" · ");
    },
    [t],
  );

  const closeInbox = useCallback(() => {
    setInboxOpen(false);
    setInboxScope(null);
  }, []);

  const openInboxGlobal = useCallback(() => {
    setInboxScope(null);
    setSearchOpen(false);
    setQuickOpenOpen(false);
    setShortcutsOpen(false);
    setCommandOpen(false);
    setInboxOpen(true);
  }, []);

  const openInboxScoped = useCallback(
    (
      scope:
        | { kind: "folder"; path: string }
        | { kind: "tag"; key: string; label: string },
    ) => {
      setInboxScope(scope);
      setSearchOpen(false);
      setQuickOpenOpen(false);
      setShortcutsOpen(false);
      setCommandOpen(false);
      setInboxOpen(true);
    },
    [],
  );

  const inboxTasks = useMemo(() => {
    if (!inboxScope) return allTasks;
    if (inboxScope.kind === "folder") {
      return allTasks.filter((task) =>
        noteUnderFolder(task.notePath, inboxScope.path),
      );
    }
    return allTasks.filter((task) => {
      if (!task.notePath) return false;
      return (
        index.byPath.get(task.notePath)?.tagKeys.includes(inboxScope.key) ??
        false
      );
    });
  }, [allTasks, inboxScope, index.byPath]);

  const inboxScopeLabel = useMemo(() => {
    if (!inboxScope) return null;
    if (inboxScope.kind === "folder") {
      return t("tasks.rollupScopeFolder", { path: inboxScope.path });
    }
    return t("tasks.rollupScopeTag", { tag: inboxScope.label });
  }, [inboxScope, t]);

  const handleWrapUnlinked = useCallback(
    async (hit: UnlinkedHit) => {
      const stem = activePathRef.current
        ? notePathToWikiStem(activePathRef.current)
        : "";
      if (!stem) return;
      const ok = await confirm(
        t("editor.unlinkedConfirmBody", {
          name: hit.name,
          stem,
        }),
        {
          title: t("editor.unlinkedConfirmTitle"),
          confirmLabel: t("editor.unlinkedWrap"),
        },
      );
      if (!ok) return;
      try {
        await persist();
        const body = await localVault.readNote(hit.path);
        const next = wrapUnlinkedInMarkdown(
          body,
          hit.lineIndex,
          hit.start,
          hit.end,
          stem,
        );
        if (next == null) {
          setOkMsg(t("editor.unlinkedStale"), 2200);
          return;
        }
        lastWrittenRef.current.set(hit.path, next);
        await localVault.writeNote(hit.path, next);
        await refreshNotes(activePathRef.current, {
          forcePaths: new Set([hit.path]),
        });
        setOkMsg(t("editor.unlinkedWrapped"), 2200);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [confirm, persist, refreshNotes, t],
  );

  const handleLinkedTaskComplete = useCallback(
    async (info: {
      notePath: string;
      lineIndex: number;
      elapsedMs: number;
    }) => {
      try {
        const cfg = await getAppConfig();
        if (cfg.focusMarkTaskDone === "never") return;
        if (cfg.focusMarkTaskDone === "ask") {
          const ok = await confirm(t("focus.markTaskAskBody"), {
            title: t("focus.markTaskAskTitle"),
            confirmLabel: t("focus.markTaskDone"),
          });
          if (!ok) return;
        }
        if (
          activePathRef.current === info.notePath &&
          dirtyRef.current
        ) {
          await persist();
        }
        const markdown =
          activePathRef.current === info.notePath
            ? contentRef.current
            : await localVault.readNote(info.notePath);
        const next = markLinkedTaskDone(
          markdown,
          info.lineIndex,
          info.elapsedMs,
        );
        if (next == null) {
          setOkMsg(t("focus.markTaskSkipped"));
          return;
        }
        lastWrittenRef.current.set(info.notePath, next);
        await localVault.writeNote(info.notePath, next);
        if (activePathRef.current === info.notePath) {
          setContent(next);
          setDirty(false);
        }
        await refreshNotes(info.notePath);
        setOkMsg(t("focus.markTaskDoneOk"));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [confirm, persist, refreshNotes, t],
  );

  const handleNewNote = async () => {
    const name = await prompt(t("vault.newNoteName"), t("common.untitled"));
    if (!name) return;
    let templateKey: string | null = defaultNoteTemplateId;
    if (noteTemplates.length > 1) {
      const names = noteTemplates.map((t) => t.name).join(", ");
      const defName =
        noteTemplates.find((t) => t.id === defaultNoteTemplateId)?.name ??
        noteTemplates[0]!.name;
      const picked = await prompt(
        t("vault.pickTemplate", { names }),
        defName,
      );
      if (picked === null) return;
      const match = noteTemplates.find(
        (t) =>
          t.name.toLowerCase() === picked.trim().toLowerCase() ||
          t.id === picked.trim(),
      );
      templateKey = match?.id ?? defaultNoteTemplateId;
    }
    try {
      await persist();
      const path = joinFolder(selectedFolderPath, name);
      const created = await localVault.createNote(path, templateKey);
      if (selectedFolderPath) {
        setExpandedFolders((prev) => new Set(prev).add(selectedFolderPath));
      }
      await refreshNotes(created.path);
      await openNote(created.path);
      await refreshUpcoming();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  handleNewNoteRef.current = () => {
    void handleNewNote();
  };

  const openOrCreateDailyNote = async (key: string) => {
    const path = dailyNotePath(key);
    try {
      await persist();
      const exists = notesRef.current.some((n) => n.path === path);
      if (!exists) {
        try {
          await localVault.createNote(path);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (!/already exists/i.test(msg)) throw err;
        }
      }
      setExpandedFolders((prev) => new Set(prev).add("Daily"));
      await refreshNotes(path);
      await openNote(path);
      setMainMode("note");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const dailyEventApi = (): DailyEventWriteApi => ({
    noteExists: (path) => notesRef.current.some((n) => n.path === path),
    persist,
    refreshNotes,
    activePath: () => activePathRef.current,
    setActiveContent: (markdown) => {
      contentRef.current = markdown;
      dirtyRef.current = true;
      setContent(markdown);
      setDirty(true);
    },
  });

  const handleCreateTimedEvent = async (payload: CreateBlockPayload) => {
    try {
      const titleRaw = await prompt(
        t("calendar.eventTitlePrompt"),
        t("calendar.defaultEventTitle"),
      );
      if (titleRaw == null) return;
      const title = titleRaw.trim() || t("calendar.defaultEventTitle");
      await appendDailyEvent(dailyEventApi(), {
        dayKey: payload.dayKey,
        startIso: payload.startIso,
        endTime: payload.endTime,
        title,
      });
      setExpandedFolders((prev) => new Set(prev).add("Daily"));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleUpdateTimedEvent = async (payload: UpdateBlockPayload) => {
    try {
      await updateEventAtLine(dailyEventApi(), {
        event: payload.event,
        startIso: payload.startIso,
        endTime: payload.endTime,
        title: payload.event.title,
        recurrence: payload.event.recurrence,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  handleDailyNoteRef.current = (day) => {
    void openOrCreateDailyNote(day ?? dayKey(new Date()));
  };

  const fileInboxChunk = async (
    target: "daily" | "folder" | "note",
    ctx: { selection: string; cursorOffset: number },
  ) => {
    try {
      await persist();
      const settings = await readSettings();
      const currentInbox = defaultInboxPath(settings);
      setInboxPath(currentInbox);
      if (activePathRef.current !== currentInbox) {
        setError(t("inbox.notInbox"));
        return;
      }
      const extracted = extractInboxChunk(contentRef.current, {
        selection: ctx.selection || null,
        cursorOffset: ctx.cursorOffset,
      });
      if (!extracted?.chunk.trim()) {
        setError(t("inbox.nothingToFile"));
        return;
      }

      let destPath: string | null = null;
      if (target === "daily") {
        destPath = dailyNotePath(dayKey(new Date()));
        const exists = notesRef.current.some((n) => n.path === destPath);
        if (!exists) {
          try {
            await localVault.createNote(destPath);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (!/already exists/i.test(msg)) throw err;
          }
        }
      } else if (target === "folder") {
        const folder =
          (await prompt(t("inbox.fileFolderPrompt"), ""))?.trim() ?? "";
        if (!folder) return;
        const cleaned = folder.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
        const stem =
          (await prompt(t("inbox.fileNoteNamePrompt"), "Filed"))?.trim() ||
          "Filed";
        const name = stem.toLowerCase().endsWith(".md") ? stem : `${stem}.md`;
        destPath = cleaned ? `${cleaned}/${name}` : name;
        try {
          await localVault.createNote(destPath);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (!/already exists/i.test(msg)) throw err;
        }
      } else {
        const pick =
          (await prompt(
            t("inbox.fileNotePathPrompt"),
            notesRef.current[0]?.path ?? "",
          ))?.trim() ?? "";
        if (!pick) return;
        destPath = pick.replace(/\\/g, "/");
        if (!notesRef.current.some((n) => n.path === destPath)) {
          setError(t("inbox.noteMissing", { path: destPath }));
          return;
        }
      }

      const backlinkOn = settings.inboxFileBacklink !== false;
      const wiki = backlinkOn
        ? `[[${inboxWikiStem(currentInbox)}]]`
        : null;
      const destBody = await localVault.readNote(destPath);
      await localVault.writeNote(
        destPath,
        appendFiledBlock(destBody, extracted.chunk, wiki),
      );
      await localVault.writeNote(currentInbox, extracted.nextContent);
      contentRef.current = extracted.nextContent;
      setContent(extracted.nextContent);
      setDirty(false);
      await refreshNotes(destPath);
      await refreshUpcoming();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const openOrCreateWeeklyNote = async (weekKey?: string) => {
    const path = weekKey
      ? weeklyNotePath(weekKey)
      : weeklyNotePathForDate(new Date());
    try {
      await persist();
      const exists = notesRef.current.some((n) => n.path === path);
      if (!exists) {
        try {
          await localVault.createNote(path);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (!/already exists/i.test(msg)) throw err;
        }
      }
      setExpandedFolders((prev) => new Set(prev).add("Weekly"));
      await refreshNotes(path);
      await openNote(path);
      setMainMode("note");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const createWikiNote = async (target: string) => {
    const path = wikiTargetToPath(target);
    const sourcePath = activePathRef.current;
    const offerBacklink = Boolean(sourcePath);
    const decision = offerBacklink
      ? await confirmWithCheck(t("vault.createWikiPrompt", { path }), {
          title: t("vault.missingWiki"),
          confirmLabel: t("vault.createAndOpen"),
          checkboxLabel: t("vault.linkBack"),
          checkboxDefault: true,
        })
      : {
          ok: await confirm(t("vault.createWikiPrompt", { path }), {
            title: t("vault.missingWiki"),
            confirmLabel: t("vault.createAndOpen"),
          }),
          checked: false,
        };
    if (!decision.ok) return;
    let templateKey: string | null = defaultNoteTemplateId;
    if (noteTemplates.length > 1) {
      const names = noteTemplates.map((x) => x.name).join(", ");
      const defName =
        noteTemplates.find((x) => x.id === defaultNoteTemplateId)?.name ??
        noteTemplates[0]!.name;
      const picked = await prompt(t("vault.pickTemplate", { names }), defName);
      if (picked === null) return;
      const match = noteTemplates.find(
        (x) =>
          x.name.toLowerCase() === picked.trim().toLowerCase() ||
          x.id === picked.trim(),
      );
      templateKey = match?.id ?? defaultNoteTemplateId;
    }
    try {
      await persist();
      try {
        await localVault.createNote(path, templateKey);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/already exists/i.test(msg)) throw err;
      }
      if (decision.checked && sourcePath) {
        const stem = notePathToWikiStem(sourcePath);
        const body = await localVault.readNote(path);
        const next = appendBacklink(body, stem);
        if (next !== body) {
          await localVault.writeNote(path, next);
        }
      }
      const folder = path.includes("/")
        ? path.slice(0, path.lastIndexOf("/"))
        : "";
      if (folder) {
        setExpandedFolders((prev) => new Set(prev).add(folder));
      }
      await refreshNotes(path);
      await openNote(path);
      setMainMode("note");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  /** Save a clip (#33): adds the "Read later" saved search once, counts a profile signal. */
  const saveClip = async (clip: Clip, open = true) => {
    const path = await clipSave(clip);
    const settings = await readSettings();
    const searches = settings.savedSearches ?? [];
    if (!searches.some((s) => s.query === READ_LATER_QUERY)) {
      await persistSavedSearches([
        ...searches,
        { id: "search-read-later", name: t("clip.readLater"), query: READ_LATER_QUERY },
      ]);
    }
    void recordProfileSignal(clip.title); // only counts if learning is on (#78)
    if (open) {
      setExpandedFolders((prev) => new Set(prev).add("Clippings"));
      setMainMode("note");
      await refreshNotes(path);
      await openNote(path);
    } else {
      await refreshNotes();
    }
    setOkMsg(t("clip.saved", { path }), 2600);
    return path;
  };

  const clipWebPage = async (url: string, open = true) => {
    setOkMsg(t("clip.fetching"), 20000);
    try {
      await persist();
      await saveClip(await clipFetch(url), open);
    } catch (err) {
      setOkMsg(null);
      setError(t("clip.failed", { error: errMessage(err) }));
    }
  };

  const handleQuickCapture = async (fromTray = false) => {
    await focusMainWindow();
    setQuickOpenOpen(false);
    setSearchOpen(false);
    setShortcutsOpen(false);
    closeInbox();
    try {
      await persist();
      // A bare link on the clipboard: offer to clip the page instead (#33).
      const url = await clipClipboardUrl().catch(() => null);
      if (url) {
        const clip = await confirm(t("clip.clipboardPrompt", { url }), {
          title: t("vault.quickCapture"),
          confirmLabel: t("clip.clipPage"),
          cancelLabel: t("clip.captureText"),
        });
        if (clip) {
          await clipWebPage(url);
          return;
        }
      }
      const source = fromTray ? "tray" : "hotkey";
      let result: QuickCaptureResult;
      try {
        result = await quickCapture(undefined, source);
      } catch (err) {
        const msg = errMessage(err);
        if (!msg.includes(t("vault.clipboardEmpty"))) throw err;
        const snippet = await prompt(t("vault.quickCapture"), "");
        if (!snippet?.trim()) return;
        result = await quickCapture(snippet.trim(), "prompt");
      }
      const parent = result.path.includes("/")
        ? result.path.replace(/\/[^/]+$/, "")
        : "";
      setExpandedFolders((prev) => {
        const next = new Set(prev);
        if (parent) next.add(parent);
        else if (!result.appended) next.add("Capture");
        return next;
      });
      setMainMode("note");
      await refreshNotes(result.path);
      await openNote(result.path);
      await refreshUpcoming();
      if (fromTray) {
        try {
          sendNotification({
            title: t("vault.quickCapture"),
            body: result.path,
          });
        } catch {
          /* permission optional */
        }
      }
    } catch (err) {
      const msg = errMessage(err);
      setError(msg);
      if (fromTray) {
        try {
          sendNotification({ title: t("vault.quickCaptureFailed"), body: msg });
        } catch {
          /* ignore */
        }
      }
    }
  };
  handleQuickCaptureRef.current = (fromTray) => {
    void handleQuickCapture(Boolean(fromTray));
  };

  useEffect(() => {
    const unlisten = listen("quick-capture", () => {
      handleQuickCaptureRef.current(true);
    });
    return () => {
      void unlisten.then((fn) => fn());
    };
  }, []);

  /** Load Read aloud playback prefs once per vault session (#88). */
  useEffect(() => {
    void readSettings()
      .then((s) => {
        readAloudPlayer.setPrefs({
          voiceByLang: s.ttsVoiceByLang ?? {},
          speakerByVoice: s.ttsSpeakerByVoice ?? {},
          speed: typeof s.ttsSpeed === "number" ? s.ttsSpeed : 1,
          readCode: s.ttsReadCode === true,
          pauseParagraphs: s.ttsPauseParagraphs !== false,
        });
      })
      .catch(() => undefined);
  }, [vaultPath]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!modKey(e)) return;
      const key = e.key.toLowerCase();
      const target = e.target as HTMLElement | null;
      const inField =
        Boolean(target?.closest?.("input, textarea, select, [contenteditable=true]")) &&
        !target?.closest?.(".cm-editor");

      const slot = inField ? null : perspectiveSlotFromKey(e);
      if (slot != null) {
        // Only swallow the key when a Perspective is bound to this slot;
        // otherwise it may be a character the user is typing (#57).
        const hit = findPerspectiveBySlot(perspectivesRef.current, slot);
        if (hit) {
          e.preventDefault();
          void applyPerspectiveRef.current(hit);
          return;
        }
      }

      // ⌘, Settings and ⌘1–⌘6 main views (#70).
      const view = viewShortcut(e);
      if (view) {
        e.preventDefault();
        setMainMode(view);
        return;
      }

      if (e.key === "\\" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        setSidebarHidden((v) => !v);
        return;
      }

      if ((e.key === "[" || e.key === "]") && !e.shiftKey && !e.altKey) {
        if (inField) return;
        e.preventDefault();
        void goNavRef.current(e.key === "[" ? -1 : 1);
        return;
      }

      if (key === "s" && !e.shiftKey) {
        e.preventDefault();
        void persistRef.current();
        return;
      }
      // ⌘⇧N / Ctrl+Shift+N is OS-global (tauri-plugin-global-shortcut); avoid double-fire.
      if (key === "d" && e.shiftKey) {
        e.preventDefault();
        setQuickOpenOpen(false);
        setSearchOpen(false);
        setShortcutsOpen(false);
        setInboxOpen(false);
        setInboxScope(null);
        setCommandOpen(false);
        handleDailyNoteRef.current();
        return;
      }
      if (key === "w" && e.shiftKey) {
        e.preventDefault();
        setQuickOpenOpen(false);
        setSearchOpen(false);
        setShortcutsOpen(false);
        setInboxOpen(false);
        setInboxScope(null);
        setCommandOpen(false);
        void openOrCreateWeeklyNote();
        return;
      }
      if (key === "n" && !e.shiftKey) {
        e.preventDefault();
        setQuickOpenOpen(false);
        setSearchOpen(false);
        setShortcutsOpen(false);
        setCommandOpen(false);
        handleNewNoteRef.current();
        return;
      }
      if (key === "p" && !e.shiftKey) {
        e.preventDefault();
        setSearchOpen(false);
        setShortcutsOpen(false);
        setCommandOpen(false);
        setQuickOpenOpen((open) => !open);
        return;
      }
      if (key === "f" && e.shiftKey) {
        e.preventDefault();
        setQuickOpenOpen(false);
        setShortcutsOpen(false);
        setInboxOpen(false);
        setInboxScope(null);
        setCommandOpen(false);
        setSearchOpen((open) => !open);
        return;
      }
      if (key === "t" && e.shiftKey) {
        e.preventDefault();
        setQuickOpenOpen(false);
        setShortcutsOpen(false);
        setSearchOpen(false);
        setCommandOpen(false);
        setInboxScope(null);
        setInboxOpen((open) => !open);
        return;
      }
      if (key === "f" && !e.shiftKey) {
        // Let CodeMirror open find/replace when the editor is focused.
        const t = e.target as HTMLElement | null;
        if (t?.closest?.(".cm-editor")) return;
        e.preventDefault();
        setQuickOpenOpen(false);
        setSearchOpen(false);
        setShortcutsOpen(false);
        setCommandOpen(false);
        filterInputRef.current?.focus();
        filterInputRef.current?.select();
        return;
      }
      if (key === "k" && e.shiftKey) {
        e.preventDefault();
        setQuickOpenOpen(false);
        setSearchOpen(false);
        setShortcutsOpen(false);
        setInboxOpen(false);
        setInboxScope(null);
        setCommandPtt(false);
        setCommandOpen((open) => !open);
        return;
      }
      if (key === "a" && e.shiftKey) {
        e.preventDefault();
        setQuickOpenOpen(false);
        setSearchOpen(false);
        setShortcutsOpen(false);
        setCommandOpen(false);
        setMainMode("note");
        setAssistOpenRequest((n) => n + 1);
        return;
      }
      if (key === "r" && e.shiftKey) {
        e.preventDefault();
        setMainMode("note");
        handleReadableChangeRef.current(!readableModeRef.current);
        return;
      }
      if (key === "r" && e.altKey && !e.shiftKey) {
        // ⌘⌥R / Ctrl+Alt+R — Read aloud (#87). CM keymap covers the editor.
        if (target?.closest?.(".cm-editor")) return;
        e.preventDefault();
        setMainMode("note");
        const snap = readAloudPlayer.snapshot();
        if (snap.playing) {
          void stopReadAloud();
        } else {
          void startReadAloud(contentRef.current, "note").then((ok) => {
            if (ok) return;
            const err = readAloudPlayer.snapshot().error;
            if (err === "no-voice" || err === "sidecar-missing") {
              setSettingsFocusSection("readAloud");
              setMainMode("settings");
              setError(t("readAloud.needVoice"));
            } else if (err === "empty") {
              setError(t("readAloud.empty"));
            }
          });
        }
        return;
      }
      if (key === "z" && e.altKey && !e.shiftKey) {
        e.preventDefault();
        setMainMode("note");
        handleZenChangeRef.current(!zenModeRef.current);
        return;
      }
      if (key === "k" && !e.shiftKey) {
        // Let CodeMirror handle ⌘K as insert-link when the editor is focused.
        const t = e.target as HTMLElement | null;
        if (t?.closest?.(".cm-editor")) return;
        e.preventDefault();
        setQuickOpenOpen(false);
        setSearchOpen(false);
        setCommandOpen(false);
        setShortcutsOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** Hold ⌘⇧L / Ctrl+⇧L: push-to-talk Needle command. */
  useEffect(() => {
    const endPtt = () => {
      if (!commandPttHeld.current) return;
      commandPttHeld.current = false;
      setCommandPtt(false);
      void commandOverlayRef.current?.stopListenAndSubmit();
    };

    const onDown = (e: KeyboardEvent) => {
      if (!modKey(e) || !e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== "l") return;
      if (e.repeat) return;
      e.preventDefault();
      e.stopPropagation();
      commandPttHeld.current = true;
      setQuickOpenOpen(false);
      setSearchOpen(false);
      setShortcutsOpen(false);
      setInboxOpen(false);
      setInboxScope(null);
      setCommandPtt(true);
      setCommandOpen(true);
      window.setTimeout(() => {
        void commandOverlayRef.current?.startListen();
      }, 0);
    };

    const onUp = (e: KeyboardEvent) => {
      if (!commandPttHeld.current) return;
      const k = e.key.toLowerCase();
      if (k === "l" || e.key === "Meta" || e.key === "Control") {
        e.preventDefault();
        endPtt();
      }
    };

    const onBlur = () => endPtt();

    window.addEventListener("keydown", onDown, true);
    window.addEventListener("keyup", onUp, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown, true);
      window.removeEventListener("keyup", onUp, true);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  const handleNewFolder = async () => {
    const name = await prompt(
      t("vault.newFolderName"),
      t("vault.defaultFolderName"),
    );
    if (!name) return;
    try {
      const path = joinFolder(selectedFolderPath, name);
      const created = await localVault.createFolder(path);
      setSelectedFolderPath(created);
      if (selectedFolderPath) {
        setExpandedFolders((prev) => new Set(prev).add(selectedFolderPath));
      }
      setExpandedFolders((prev) => new Set(prev).add(created));
      await refreshNotes(activePath);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleMoveNote = async (from: string, folderPath: string | null) => {
    const base = from.includes("/")
      ? from.slice(from.lastIndexOf("/") + 1)
      : from;
    const to = folderPath ? `${folderPath}/${base}` : base;
    if (to === from) return;
    try {
      await persist();
      const moved = await localVault.renameNote(from, to);
      if (folderPath) {
        setExpandedFolders((prev) => new Set(prev).add(folderPath));
      }
      await refreshNotes(moved.path);
      if (activePath === from) await openNote(moved.path);
      await refreshUpcoming();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRename = async () => {
    if (!activePath) return;
    const nextName = await prompt(t("vault.renameNote"), activePath);
    if (!nextName || nextName === activePath) return;
    try {
      await persist();
      const renamed = await localVault.renameNote(activePath, nextName);
      await refreshNotes(renamed.path);
      await openNote(renamed.path);
      await refreshUpcoming();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDuplicate = async () => {
    if (!activePath) return;
    const slash = activePath.lastIndexOf("/");
    const folder = slash >= 0 ? activePath.slice(0, slash) : null;
    const stem =
      slash >= 0
        ? activePath.slice(slash + 1).replace(/\.md$/i, "")
        : activePath.replace(/\.md$/i, "");
    const defaultName = joinFolder(folder, `${stem} copy`);
    const nextName = await prompt(t("vault.duplicateNote"), defaultName);
    if (!nextName || !nextName.trim()) return;
    try {
      await persist();
      const duplicated = await localVault.duplicateNote(
        activePath,
        nextName.trim(),
      );
      await refreshNotes(duplicated.path);
      await openNote(duplicated.path);
      await refreshUpcoming();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDelete = async () => {
    if (!activePath) return;
    const ok = await confirm(t("vault.moveToTrashPrompt", { path: activePath }), {
      title: t("vault.moveToTrash"),
      danger: true,
      confirmLabel: t("vault.moveToTrash"),
    });
    if (!ok) return;
    try {
      await localVault.deleteNote(activePath);
      const next = await refreshNotes(null);
      if (next) await openNote(next);
      else {
        setActivePath(null);
        setContent("");
        setDirty(false);
      }
      await refreshUpcoming();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClose = async () => {
    await persist();
    cancelAutoSync();
    setAutoSyncEnabled(false);
    await stopReadAloud();
    await closeVault();
    onCloseVault();
  };

  const handleSwitchVault = async (path: string) => {
    setSwitcherOpen(false);
    if (path === vaultPath) return;
    await persist();
    cancelAutoSync();
    setAutoSyncEnabled(false);
    onSwitchVault(path);
  };

  // Stable props for the memoized sidebar (NoteTree, UpcomingStrip): handlers
  // keep one identity; data lookups change only when their data does (#51).
  const treeToggleExpand = useStableCallback((folderPath: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) next.delete(folderPath);
      else next.add(folderPath);
      return next;
    });
  });
  const treeOpenNote = useStableCallback((path: string) => {
    void (async () => {
      await persist();
      await openNote(path);
      setMainMode("note");
    })();
  });
  const treeMoveNote = useStableCallback((from: string, folder: string | null) => {
    void handleMoveNote(from, folder);
  });
  // Keyboard move (#65): M on a note in the tree asks for the target folder.
  const treeRequestMove = useStableCallback((path: string) => {
    void (async () => {
      const current = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
      const answer = await prompt(t("notes.moveToPrompt"), current);
      if (answer == null) return;
      const folder = answer.trim().replace(/^\/+|\/+$/g, "");
      if (folder === current) return;
      await handleMoveNote(path, folder || null);
    })();
  });
  const treeNoteMeta = useCallback((path: string) => index.byPath.get(path), [index]);
  const treeFolderRollup = useCallback(
    (path: string) => folderRollups.get(path),
    [folderRollups],
  );
  const treeOpenFolderRollup = useStableCallback((path: string) =>
    openInboxScoped({ kind: "folder", path }),
  );
  const openTaskCount = useMemo(() => openTasks(allTasks).length, [allTasks]);
  const upcomingOpenTask = useStableCallback((task: TaskItem) => {
    void (async () => {
      if (!task.notePath) return;
      await persist();
      await openNote(task.notePath, { line: task.lineIndex });
    })();
  });

  const autoSyncHint = useMemo(() => {
    if (!autoSyncOnSave) return null;
    switch (autoSyncStatus.kind) {
      case "scheduled":
        return {
          label: t("common.soon"),
          pip: "sync-busy" as const,
          title: t("sync.syncSoon"),
        };
      case "syncing":
        return {
          label: t("common.syncShort"),
          pip: "sync-busy" as const,
          title: t("sync.syncing"),
        };
      case "ok":
        return {
          label: t("common.syncOkShort"),
          pip: "sync-ok" as const,
          title: t("sync.synced"),
        };
      case "offline":
        return {
          label: autoSyncStatus.ahead
            ? `${t("common.offlineShort")} · ${autoSyncStatus.ahead}`
            : t("common.offlineShort"),
          pip: "" as const,
          title: `${t("sync.waiting", { count: autoSyncStatus.ahead })} · ${t("sync.offlineRetryAt", {
            time: new Date(autoSyncStatus.nextRetryAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          })}`,
        };
      case "error":
        return {
          label: t("common.syncErrShort"),
          pip: "sync-error" as const,
          title: autoSyncStatus.message,
        };
      case "idle":
      case "skipped":
        return {
          label: t("common.idle"),
          pip: "" as const,
          title: t("common.autoSyncOn"),
        };
      default:
        return null;
    }
  }, [autoSyncOnSave, autoSyncStatus, t]);

  const handleRenameTag = async (from: string) => {
    const to = await prompt(t("vault.renameTagPrompt", { from }), from);
    if (!to || to.trim() === from) return;
    try {
      await persist();
      await renameTagAcrossVault(from, to.trim());
      await refreshNotes(activePathRef.current);
      if (activePathRef.current) {
        const text = await localVault.readNote(activePathRef.current);
        setContent(text);
        setDirty(false);
      }
      if (tagFilter && tagKey(tagFilter) === tagKey(from)) {
        setTagFilter(to.trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleMergeTag = async (from: string) => {
    const into = await prompt(`Merge tag “${from}” into`, "");
    if (!into || !into.trim()) return;
    try {
      await persist();
      await mergeTagAcrossVault(from, into.trim());
      await refreshNotes(activePathRef.current);
      if (activePathRef.current) {
        const text = await localVault.readNote(activePathRef.current);
        setContent(text);
        setDirty(false);
      }
      if (tagFilter && tagKey(tagFilter) === tagKey(from)) {
        setTagFilter(into.trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const shortPath =
    vaultPath.length > 42 ? `…${vaultPath.slice(-40)}` : vaultPath;
  const showInFolderLabel = revealLabel();

  const handleRevealVault = async () => {
    try {
      await revealPath(vaultPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRevealNote = async () => {
    if (!activePath) return;
    try {
      await revealPath(absVaultPath(vaultPath, activePath));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    if (zenMode) {
      document.documentElement.dataset.zen = "true";
    } else {
      delete document.documentElement.dataset.zen;
    }
    return () => {
      delete document.documentElement.dataset.zen;
    };
  }, [zenMode]);

  useEffect(() => {
    if (!spaceMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest?.(".space-chip-wrap")) return;
      setSpaceMenuOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [spaceMenuOpen]);

  return (
    <div
      className="app-shell-main"
      data-zen={zenMode ? "true" : undefined}
      data-sidebar={sidebarHidden ? "hidden" : undefined}
      style={{ ["--sidebar-width" as string]: `${sidebarWidth}px` }}
    >
      {sidebarHidden && !zenMode && (
        <button
          type="button"
          className="btn btn-ghost btn-icon sidebar-show"
          title={`${t("sidebar.show")} (${t("sidebar.toggleKeys")})`}
          aria-label={t("sidebar.show")}
          onClick={() => setSidebarHidden(false)}
        >
          <PanelLeftOpen size={16} strokeWidth={1.75} aria-hidden className="rtl-flip" />
        </button>
      )}
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="sidebar-brand-row">
            <BrandMark />
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              title={`${t("sidebar.hide")} (${t("sidebar.toggleKeys")})`}
              aria-label={t("sidebar.hide")}
              onClick={() => setSidebarHidden(true)}
            >
              <PanelLeftClose size={16} strokeWidth={1.75} aria-hidden className="rtl-flip" />
            </button>
            <ToolbarMenu
              label={t("common.more")}
              icon={MoreHorizontal}
              title={t("insight.moreViews")}
              active={
                mainMode === "brief" ||
                mainMode === "insight" ||
                mainMode === "board" ||
                mainMode === "review" ||
                mainMode === "news" ||
                mainMode === "sync" ||
                mainMode === "settings"
              }
              align="right"
              items={[
                {
                  id: "brief",
                  label: t("brief.menu"),
                  onSelect: () => setMainMode("brief"),
                },
                {
                  id: "insight",
                  label: t("insight.title"),
                  onSelect: () => setMainMode("insight"),
                },
                {
                  id: "board",
                  label: t("board.menu"),
                  onSelect: () => setMainMode("board"),
                },
                {
                  id: "review",
                  label: t("cards.menu"),
                  onSelect: () => setMainMode("review"),
                },
                {
                  id: "news",
                  label: t("news.title"),
                  onSelect: () => setMainMode("news"),
                },
                {
                  id: "sync",
                  label: t("common.sync"),
                  onSelect: () => setMainMode("sync"),
                },
                {
                  id: "settings",
                  label: t("common.settings"),
                  onSelect: () => setMainMode("settings"),
                },
              ]}
            />
          </div>
          {perspectives.length > 0 && (
            <div className="space-chip-wrap">
              {(() => {
                const active = perspectives.find(
                  (p) => p.id === activePerspectiveId,
                );
                const Icon = spaceIconComponent(active?.icon);
                const accent = normalizeSpaceAccent(active?.accent);
                return (
                  <button
                    type="button"
                    className={`space-chip${spaceMenuOpen ? " open" : ""}`}
                    style={
                      accent
                        ? ({ "--space-accent": accent } as CSSProperties)
                        : undefined
                    }
                    aria-expanded={spaceMenuOpen}
                    aria-haspopup="listbox"
                    title={t("org.spaceChip")}
                    onClick={() => setSpaceMenuOpen((open) => !open)}
                  >
                    <span
                      className="space-chip-accent"
                      aria-hidden
                    />
                    <Icon size={14} strokeWidth={1.75} aria-hidden />
                    <span className="space-chip-label">
                      {active ? active.name : t("org.spaceNone")}
                    </span>
                  </button>
                );
              })()}
              {spaceMenuOpen && (
                <div className="space-chip-menu" role="listbox">
                  {perspectives.map((p) => {
                    const Icon = spaceIconComponent(p.icon);
                    const accent = normalizeSpaceAccent(p.accent);
                    return (
                      <div key={p.id} className="space-chip-menu-row">
                        <button
                          type="button"
                          role="option"
                          aria-selected={activePerspectiveId === p.id}
                          className={`space-chip-menu-btn${activePerspectiveId === p.id ? " active" : ""}`}
                          style={
                            accent
                              ? ({
                                  "--space-accent": accent,
                                } as CSSProperties)
                              : undefined
                          }
                          onClick={() => void applyPerspective(p)}
                        >
                          <span className="space-desk-accent" aria-hidden />
                          <Icon size={14} strokeWidth={1.75} aria-hidden />
                          <span>{p.name}</span>
                          {p.shortcutSlot != null && (
                            <span className="space-slot-badge muted">
                              {p.shortcutSlot}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost pinned-unpin-btn"
                          title={t("org.editSpace")}
                          aria-label={t("org.editSpace")}
                          onClick={() => {
                            setSpaceMenuOpen(false);
                            setEditingPerspective(p);
                          }}
                        >
                          <Pencil size={12} strokeWidth={1.75} aria-hidden />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          <div className="sidebar-toolbar">
            <input
              ref={filterInputRef}
              className="field"
              placeholder={t("vault.filterNotes")}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <IconBtn
              icon={FilePlus}
              title={
                selectedFolderPath
                  ? t("vault.newNoteIn", { folder: selectedFolderPath })
                  : t("vault.newNote")
              }
              onClick={() => void handleNewNote()}
            />
            <IconBtn
              icon={FolderPlus}
              title={
                selectedFolderPath
                  ? t("vault.newFolderIn", { folder: selectedFolderPath })
                  : t("vault.newFolder")
              }
              onClick={() => void handleNewFolder()}
            />
            <ToolbarMenu
              label={t("search.sort")}
              icon={ArrowUpDown}
              title={`${t("search.sort")}: ${noteSort === "name" ? t("search.sortName") : t("search.sortModified")}`}
              active={false}
              align="right"
              items={[
                {
                  id: "name",
                  label: t("search.sortName"),
                  checked: noteSort === "name",
                  onSelect: () => handleNoteSortChange("name"),
                },
                {
                  id: "modified",
                  label: t("search.sortModified"),
                  checked: noteSort === "modified",
                  onSelect: () => handleNoteSortChange("modified"),
                },
              ]}
            />
            {(index.tags.length > 0 || index.categories.length > 0) && (
              <ToolbarMenu
                label={t("search.filters")}
                icon={ListFilter}
                title={
                  tagFilter || categoryFilter
                    ? t("search.filtersActive")
                    : t("search.filters")
                }
                active={Boolean(tagFilter || categoryFilter)}
                align="right"
                panel={
                  <div className="menu-popover-panel">
                    <div className="filter-chips">
                      {index.categories.map((cat) => (
                        <button
                          key={`c-${cat.label}`}
                          type="button"
                          className={`pill ${
                            categoryFilter?.toLowerCase() ===
                            cat.label.toLowerCase()
                              ? "active"
                              : ""
                          }`}
                          onClick={() =>
                            setCategoryFilter((cur) =>
                              cur?.toLowerCase() === cat.label.toLowerCase()
                                ? null
                                : cat.label,
                            )
                          }
                        >
                          {cat.label}
                        </button>
                      ))}
                      {index.tags.map((tag) => {
                        const rollup = tagRollups.get(tag.key);
                        return (
                          <span
                            key={`t-${tag.key}`}
                            className="filter-chip-with-rollup"
                          >
                            <button
                              type="button"
                              className={`pill ${
                                tagFilter && tagKey(tagFilter) === tag.key
                                  ? "active"
                                  : ""
                              }`}
                              onClick={() =>
                                setTagFilter((cur) =>
                                  cur && tagKey(cur) === tag.key
                                    ? null
                                    : tag.label,
                                )
                              }
                            >
                              #{tag.label}
                            </button>
                            {rollup && rollup.open > 0 ? (
                              <button
                                type="button"
                                className={`filter-chip-rollup${
                                  rollup.overdue > 0 ? " has-overdue" : ""
                                }`}
                                title={formatRollupTitle(rollup)}
                                aria-label={formatRollupTitle(rollup)}
                                onClick={() =>
                                  openInboxScoped({
                                    kind: "tag",
                                    key: tag.key,
                                    label: tag.label,
                                  })
                                }
                              >
                                {rollup.open}
                              </button>
                            ) : null}
                          </span>
                        );
                      })}
                    </div>
                    {(tagFilter || categoryFilter) && (
                      <div className="menu-popover-actions">
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => {
                            setTagFilter(null);
                            setCategoryFilter(null);
                          }}
                        >
                          {t("common.clearFilters")}
                        </button>
                      </div>
                    )}
                  </div>
                }
              />
            )}
          </div>
          <div
            className="mode-segmented"
            role="group"
            aria-label={t("insight.primaryViews")}
          >
            <button
              type="button"
              className={mainMode === "note" ? "active" : ""}
              title={t("common.notes")}
              aria-label={t("common.notes")}
              aria-pressed={mainMode === "note"}
              onClick={() => setMainMode("note")}
            >
              <FileText aria-hidden />
            </button>
            <button
              type="button"
              className={mainMode === "calendar" ? "active" : ""}
              title={t("common.calendar")}
              aria-label={t("common.calendar")}
              aria-pressed={mainMode === "calendar"}
              onClick={() => setMainMode("calendar")}
            >
              <Calendar aria-hidden />
            </button>
            <button
              type="button"
              className={mainMode === "focus" ? "active" : ""}
              title={t("common.focus")}
              aria-label={t("common.focus")}
              aria-pressed={mainMode === "focus"}
              onClick={() => {
                setFocusLaunch(null);
                setMainMode("focus");
              }}
            >
              <Timer aria-hidden />
            </button>
            <button
              type="button"
              className={mainMode === "library" ? "active" : ""}
              title={t("common.library")}
              aria-label={t("common.library")}
              aria-pressed={mainMode === "library"}
              onClick={() => setMainMode("library")}
            >
              <Images aria-hidden />
            </button>
          </div>
          {(tagFilter || categoryFilter) && (
            <div className="filter-chips filter-chips-active">
              {categoryFilter && (
                <button
                  type="button"
                  className="pill active"
                  title={t("search.clearCategory")}
                  onClick={() => setCategoryFilter(null)}
                >
                  {categoryFilter}
                  <span aria-hidden> ×</span>
                </button>
              )}
              {tagFilter && (
                <button
                  type="button"
                  className="pill active"
                  title={t("search.clearTag")}
                  onClick={() => setTagFilter(null)}
                >
                  #{tagFilter}
                  <span aria-hidden> ×</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="note-list">
          <div className="sidebar-presets">
            <div className="pinned-notes-title">
              {t("search.savedSearches")}
              <button
                type="button"
                className="btn btn-ghost sidebar-preset-add"
                title={t("search.addSavedSearch")}
                aria-label={t("search.addSavedSearch")}
                onClick={() => {
                  void (async () => {
                    const q =
                      lastSearchQuery.trim() ||
                      (await prompt(t("search.saveSearchQuery"), "")) ||
                      "";
                    if (!q.trim()) return;
                    await saveSearchPreset(q.trim());
                  })();
                }}
              >
                +
              </button>
            </div>
            {savedSearches.length === 0 ? (
              <p className="muted sidebar-preset-empty">
                {t("search.savedSearchesEmpty")}
              </p>
            ) : (
              savedSearches.map((s) => (
                <div key={s.id} className="pinned-note-row">
                  <button
                    type="button"
                    className="pinned-note-btn"
                    title={s.query}
                    onClick={() => openSavedSearch(s.query)}
                  >
                    <span>{s.name}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost pinned-unpin-btn"
                    title={t("common.delete")}
                    aria-label={t("common.delete")}
                    onClick={() =>
                      void persistSavedSearches(
                        savedSearches.filter((x) => x.id !== s.id),
                      )
                    }
                  >
                    ×
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="sidebar-presets">
            <div className="pinned-notes-title">
              {t("org.perspectives")}
              <button
                type="button"
                className="btn btn-ghost sidebar-preset-add"
                title={t("org.savePerspective")}
                aria-label={t("org.savePerspective")}
                onClick={() => void saveCurrentPerspective()}
              >
                +
              </button>
            </div>
            {perspectives.length === 0 ? (
              <p className="muted sidebar-preset-empty">
                {t("org.perspectivesEmpty")}
              </p>
            ) : (
              perspectives.map((p) => {
                const Icon = spaceIconComponent(p.icon);
                const accent = normalizeSpaceAccent(p.accent);
                return (
                  <div key={p.id} className="pinned-note-row space-desk-row">
                    <button
                      type="button"
                      className={`pinned-note-btn space-desk-btn${activePerspectiveId === p.id ? " active" : ""}`}
                      style={
                        accent
                          ? ({ "--space-accent": accent } as CSSProperties)
                          : undefined
                      }
                      onClick={() => void applyPerspective(p)}
                    >
                      <span className="space-desk-accent" aria-hidden />
                      <Icon size={14} strokeWidth={1.75} aria-hidden />
                      <span className="space-desk-name">{p.name}</span>
                      {p.shortcutSlot != null && (
                        <span className="space-slot-badge muted">
                          {p.shortcutSlot}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost pinned-unpin-btn"
                      title={t("org.editSpace")}
                      aria-label={t("org.editSpace")}
                      onClick={() => setEditingPerspective(p)}
                    >
                      <Pencil size={12} strokeWidth={1.75} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost pinned-unpin-btn"
                      title={t("common.delete")}
                      aria-label={t("common.delete")}
                      onClick={() =>
                        void persistPerspectives(
                          perspectives.filter((x) => x.id !== p.id),
                          activePerspectiveId === p.id
                            ? null
                            : activePerspectiveId,
                        )
                      }
                    >
                      ×
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {pinnedNotes.length > 0 && (
            <div className="pinned-notes">
              <div className="pinned-notes-title">{t("notes.pinned")}</div>
              {pinnedNotes.map((path) => {
                const note = notes.find((n) => n.path === path);
                if (!note) return null;
                return (
                  <div key={path} className="pinned-note-row">
                    <button
                      type="button"
                      className={`pinned-note-btn${activePath === path && mainMode === "note" ? " active" : ""}`}
                      onClick={() => {
                        void (async () => {
                          await persist();
                          await openNote(path);
                          setMainMode("note");
                        })();
                      }}
                    >
                      <Pin size={12} aria-hidden />
                      <span>{note.name}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost pinned-unpin-btn"
                      title={t("notes.unpin")}
                      aria-label={t("notes.unpin")}
                      onClick={() => void togglePinnedNote(path)}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          {selectedFolderPath && (
            <div className="tree-context muted">
              {t("vault.inFolderLabel")}{" "}
              <span className="mono">{selectedFolderPath}</span>
            </div>
          )}
          <NoteTree
            nodes={tree}
            activePath={mainMode === "note" ? activePath : null}
            selectedFolderPath={selectedFolderPath}
            expanded={displayExpanded}
            onToggleExpand={treeToggleExpand}
            onSelectFolder={setSelectedFolderPath}
            onOpenNote={treeOpenNote}
            onMoveNote={treeMoveNote}
            noteMeta={treeNoteMeta}
            folderRollup={treeFolderRollup}
            folderRollupTitle={formatRollupTitle}
            onOpenFolderRollup={treeOpenFolderRollup}
            onRequestMove={treeRequestMove}
          />
          {tree.length === 0 && (
            <div className="sidebar-empty">
              <span>{t("common.noNotesMatch")}</span>
              {(tagFilter || categoryFilter || filter.trim()) && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setTagFilter(null);
                    setCategoryFilter(null);
                    setFilter("");
                  }}
                >
                  {t("common.clearFilters")}
                </button>
              )}
            </div>
          )}
        </div>

        <UpcomingStrip
          tasks={upcoming}
          openCount={openTaskCount}
          onOpenTask={upcomingOpenTask}
          onOpenInbox={openInboxGlobal}
        />

        <div className="sidebar-footer">
          <div className="sidebar-footer-status">
            <span className="path" title={vaultPath}>
              {shortPath}
            </span>
            {autoSyncHint && (
              <span className="sidebar-sync" title={autoSyncHint.title}>
                <span
                  className={`sidebar-sync-pip${autoSyncHint.pip ? ` ${autoSyncHint.pip}` : ""}`}
                  aria-hidden
                />
                {autoSyncHint.label}
              </span>
            )}
          </div>
          <div className="sidebar-footer-tools">
            <IconBtn
              icon={FolderOpen}
              title={showInFolderLabel}
              onClick={() => void handleRevealVault()}
            />
            <IconBtn
              icon={Trash2}
              title={t("common.trash")}
              active={mainMode === "trash"}
              aria-pressed={mainMode === "trash"}
              onClick={() => setMainMode("trash")}
            />
            <IconBtn
              icon={ArrowLeftRight}
              title={t("vault.switchVault")}
              onClick={() => setSwitcherOpen(true)}
            />
            <IconBtn
              icon={LogOut}
              title={t("vault.closeVault")}
              onClick={handleClose}
            />
          </div>
        </div>
        <div
          className="sidebar-resize"
          role="separator"
          aria-orientation="vertical"
          aria-label={t("sidebar.resize")}
          aria-valuenow={sidebarWidth}
          aria-valuemin={180}
          aria-valuemax={420}
          tabIndex={0}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            sidebarDrag.current = { startX: e.clientX, startWidth: sidebarWidth };
          }}
          onPointerMove={(e) => {
            const d = sidebarDrag.current;
            if (!d) return;
            const rtl = document.documentElement.dir === "rtl";
            const delta = (e.clientX - d.startX) * (rtl ? -1 : 1);
            setSidebarWidth(clampSidebarWidth(d.startWidth + delta));
          }}
          onPointerUp={() => {
            sidebarDrag.current = null;
          }}
          onKeyDown={(e) => {
            const next = sidebarWidthForKey(sidebarWidth, e.key, document.documentElement.dir === "rtl");
            if (next == null) return;
            e.preventDefault();
            setSidebarWidth(next);
          }}
        />
      </aside>

      <ErrorBoundary area={`panel:${mainMode}`} resetKeys={[mainMode, activePath]}>
      {mainMode === "brief" ? (
        <MorningBrief
          dayKey={dayKey(new Date())}
          tasks={allTasks}
          events={allEvents}
          pinnedNotes={pinnedNotes}
          noteExists={(path) => notes.some((n) => n.path === path)}
          onOpenTask={(notePath, lineIndex) => {
            void (async () => {
              await persist();
              await openNote(notePath, { line: lineIndex });
              setMainMode("note");
            })();
          }}
          onOpenNote={(path) => {
            void (async () => {
              await persist();
              await openNote(path);
              setMainMode("note");
            })();
          }}
          onOpenOrCreateDaily={(key) => {
            void openOrCreateDailyNote(key);
          }}
          onDismissToday={() => {
            const today = dayKey(new Date());
            void setBriefPrefs({ showOnOpen: true, dismissedDay: today })
              .then(() => setMainMode("note"))
              .catch((err) =>
                setError(err instanceof Error ? err.message : String(err)),
              );
          }}
          onOpenNotes={() => setMainMode("note")}
          onNeedReadAloudVoice={() => {
            setSettingsFocusSection("readAloud");
            setMainMode("settings");
          }}
          onError={setError}
          onInsertIntoDaily={async (markdown) => {
            const key = dayKey(new Date());
            const path = dailyNotePath(key);
            await persist();
            const exists = notesRef.current.some((n) => n.path === path);
            if (!exists) {
              try {
                await localVault.createNote(path);
              } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                if (!/already exists/i.test(msg)) throw err;
              }
            }
            const body = await localVault.readNote(path);
            const next = body.endsWith("\n")
              ? `${body}\n${markdown.trim()}\n`
              : `${body}\n\n${markdown.trim()}\n`;
            await localVault.writeNote(path, next);
            await refreshNotes(path);
            await openNote(path);
            setMainMode("note");
          }}
        />
      ) : mainMode === "insight" ? (
        <InsightView
          index={index}
          notes={notes}
          tasks={allTasks}
          folders={folders}
          activePath={activePath}
          onOpenNote={async (path) => {
            await persist();
            await openNote(path);
          }}
          onOpenDaily={(key) => {
            void openOrCreateDailyNote(key);
          }}
          onFilterTag={setTagFilter}
          onFilterCategory={setCategoryFilter}
          onRenameTag={handleRenameTag}
          onMergeTag={handleMergeTag}
          onClose={() => setMainMode("note")}
        />
      ) : mainMode === "library" ? (
        <MediaLibrary
          activeNotePath={activePath}
          noteContent={content}
          refreshToken={mediaRefreshToken}
          onError={setError}
          onClose={() => setMainMode("note")}
          onInsertIntoNote={(next) => {
            if (!activePath) {
              setError(t("media.openNoteFirst"));
              return;
            }
            onContentChange(next);
            setMainMode("note");
          }}
        />
      ) : mainMode === "review" ? (
        <ReviewPanel
          cards={collectCardsFromDocs(
            corpus.docs.map((d) => ({
              path: d.path,
              body: d.lines.join("\n"),
            })),
          )}
          onClose={() => setMainMode("note")}
          onOpenNote={(path) => {
            void (async () => {
              await persist();
              await openNote(path);
              setMainMode("note");
            })();
          }}
        />
      ) : mainMode === "board" ? (
        <BoardView
          tasks={allTasks}
          activeNotePath={activePath}
          onClose={() => setMainMode("note")}
          onError={setError}
          onBoardChange={setTaskBoard}
          onSetCardDue={handleBoardSetCardDue}
          onOpenNote={async (path, opts) => {
            await persist();
            await openNote(path, { line: opts?.line });
            setMainMode("note");
          }}
        />
      ) : mainMode === "calendar" ? (
        <CalendarView
          tasks={calendarTasks}
          events={allEvents}
          onClose={() => setMainMode("note")}
          onError={setError}
          onImported={() => {
            void (async () => {
              await refreshNotes();
              await refreshUpcoming();
            })();
          }}
          onOpenDailyNote={(key) => {
            void openOrCreateDailyNote(key);
          }}
          onOpenWeeklyNote={(weekKey) => {
            void openOrCreateWeeklyNote(weekKey);
          }}
          onCreateTimedEvent={(payload) => {
            void handleCreateTimedEvent(payload);
          }}
          onUpdateTimedEvent={(payload) => {
            void handleUpdateTimedEvent(payload);
          }}
          onOpenTask={(task) => {
            void (async () => {
              if (!task.notePath) return;
              if (task.notePath.startsWith("__board__/")) {
                setMainMode("board");
                return;
              }
              await persist();
              await openNote(task.notePath, {
                line: task.lineIndex >= 0 ? task.lineIndex : undefined,
              });
              setMainMode("note");
            })();
          }}
          onOpenEvent={(event) => {
            void (async () => {
              if (!event.notePath) return;
              await persist();
              await openNote(event.notePath, { line: event.lineIndex });
              setMainMode("note");
            })();
          }}
        />
      ) : mainMode === "focus" ? (
        <FocusPanel
          key={`${focusLaunch?.action ?? ""}:${focusLaunch?.linkedNotePath ?? ""}:${focusLaunch?.linkedLineIndex ?? ""}:${focusLaunch?.initialMs ?? focusLaunch?.targetMs ?? focusLaunch?.initialMinutes ?? ""}:${focusLaunch?.kind ?? ""}:${focusLaunch?.label ?? ""}`}
          onClose={() => {
            setFocusLaunch(null);
            setMainMode("note");
          }}
          initialMinutes={focusLaunch?.initialMinutes}
          initialMs={focusLaunch?.initialMs}
          linkedNotePath={focusLaunch?.linkedNotePath}
          linkedLineIndex={focusLaunch?.linkedLineIndex}
          autoStartCountdown={focusLaunch?.autoStartCountdown}
          action={focusLaunch?.action}
          kind={focusLaunch?.kind}
          workMs={focusLaunch?.workMs}
          breakMs={focusLaunch?.breakMs}
          targetMs={focusLaunch?.targetMs}
          label={focusLaunch?.label}
          onLinkedTaskComplete={(info) => {
            void handleLinkedTaskComplete(info);
          }}
        />
      ) : mainMode === "sync" ? (
        <SyncPanel
          onClose={() => {
            setSyncConflictSession(false);
            setMainMode("note");
          }}
          autoSyncOnSave={autoSyncOnSave}
          onAutoSyncChange={(enabled) => void handleAutoSyncChange(enabled)}
          autoSyncStatus={autoSyncStatus}
          vaultPath={vaultPath}
          openConflictSession={syncConflictSession}
          onOpenNote={(path) => {
            void (async () => {
              await persist();
              await openNote(path);
              setMainMode("note");
            })();
          }}
        />
      ) : mainMode === "settings" ? (
        <SettingsPanel
          onClose={() => {
            setSettingsFocusSection(null);
            setMainMode("note");
          }}
          focusSection={settingsFocusSection}
          noteTemplate={noteTemplate}
          onNoteTemplateChange={(template) =>
            void handleNoteTemplateChange(template)
          }
          noteTemplates={noteTemplates}
          defaultNoteTemplateId={defaultNoteTemplateId}
          onNoteTemplatesChange={(templates, defaultId) =>
            void handleNoteTemplatesChange(templates, defaultId)
          }
          onAssistRecipesChange={() => void refreshAssistRecipes()}
          vaultPath={vaultPath}
          onNotesRefresh={async () => {
            await refreshNotes(activePathRef.current);
          }}
          gitUserName={gitUserName}
          gitUserEmail={gitUserEmail}
          onGitIdentityChange={(name, email) =>
            void handleGitIdentityChange(name, email)
          }
          fontSize={fontSize}
          tabWidth={tabWidth}
          saveDebounceMs={saveDebounceMs}
          onEditorPrefsChange={handleEditorPrefsChange}
          onSpellcheckChange={setEditorSpellcheck}
          onOpenNote={(path) => {
            void (async () => {
              await persist();
              await openNote(path);
              setMainMode("note");
            })();
          }}
          notes={notes}
          folders={folders}
          vaultIndex={index}
        />
      ) : mainMode === "news" ? (
        <NewsView
          onClose={() => setMainMode("note")}
          onError={setError}
          onOk={(msg) => setOkMsg(msg)}
          onClipArticle={(url) => clipWebPage(url, false)}
        />
      ) : mainMode === "trash" ? (
        <TrashPanel
          onClose={() => setMainMode("note")}
          onRestored={(path) => {
            void (async () => {
              await refreshNotes(path);
              await openNote(path);
              await refreshUpcoming();
              setMainMode("note");
            })();
          }}
        />
      ) : activeNote && boardOpen ? (
        <CanvasBoard
          markdown={content}
          saveDebounceMs={saveDebounceMs}
          onMarkdownChange={(next) => {
            onContentChange(next);
            setDirty(true);
            if (saveTimer.current) window.clearTimeout(saveTimer.current);
            saveTimer.current = window.setTimeout(() => {
              void persist();
            }, saveDebounceMs);
          }}
          onClose={() => setBoardOpen(false)}
        />
      ) : activeNote ? (
        <NoteEditor
          notePath={activeNote.path}
          noteName={activeNote.name}
          onSelectFolder={(folderPath) => {
            setSelectedFolderPath(folderPath);
            if (folderPath) {
              setExpandedFolders((prev) => {
                const next = new Set(prev);
                for (const p of folderAncestorPaths(folderPath)) {
                  next.add(p);
                }
                return next;
              });
            }
          }}
          content={content}
          notes={notes}
          indexedNotes={index.notes}
          viewMode={editorViewMode}
          onViewModeChange={handleViewModeChange}
          readable={readableMode}
          onReadableChange={handleReadableChange}
          zen={zenMode}
          onZenChange={handleZenChange}
          zenTypewriter={zenTypewriter}
          onZenTypewriterChange={handleZenTypewriterChange}
          onContentChange={onContentChange}
          onSaved={() => {
            dirtyRef.current = true;
            setDirty(true);
            if (saveTimer.current) window.clearTimeout(saveTimer.current);
            saveTimer.current = window.setTimeout(() => {
              void persist();
            }, 200);
          }}
          onRename={handleRename}
          onDuplicate={() => void handleDuplicate()}
          onReveal={() => void handleRevealNote()}
          revealLabel={showInFolderLabel}
          onDelete={handleDelete}
          onOpenNote={(path, opts) => {
            void (async () => {
              await persist();
              await openNote(path, { line: opts?.line });
            })();
          }}
          vaultIndex={index}
          tasks={allTasks}
          events={allEvents}
          onCreateWiki={(target) => {
            void createWikiNote(target);
          }}
          onError={setError}
          dirty={dirty}
          saving={saving}
          fontSize={fontSize}
          tabWidth={tabWidth}
          spellcheck={editorSpellcheck}
          revealLine={revealLine}
          onRevealLineDone={() => setRevealLine(null)}
          onStartFocus={(ms, opts) => {
            setFocusLaunch({
              initialMs: ms,
              linkedNotePath: activeNote.path,
              linkedLineIndex: opts?.lineIndex ?? null,
              autoStartCountdown: true,
            });
            setMainMode("focus");
          }}
          onMediaSaved={() => setMediaRefreshToken((n) => n + 1)}
          onOpenBoard={() => {
            if (!hasCanvasFence(content)) {
              const next = replaceCanvasFence(content, emptyCanvasDoc());
              onContentChange(next);
              setDirty(true);
            }
            setBoardOpen(true);
          }}
          modifiedMs={activeNote.modifiedMs}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          holdDictateEnabled={!commandOpen}
          assistOpenRequest={assistOpenRequest}
          onOpenReadAloudSettings={() => {
            setSettingsFocusSection("readAloud");
            setMainMode("settings");
          }}
          pinned={pinnedNotes.includes(activeNote.path)}
          onTogglePin={() => void togglePinnedNote(activeNote.path)}
          noteTemplates={noteTemplates}
          assistRecipes={assistRecipes}
          corpus={corpus}
          onAssistMessage={(msg) => {
            setError(null);
            setOkMsg(msg, 2800);
          }}
          assistActionHandlers={{
            createNote: async (title, template) => {
              await persist();
              const name = title?.trim() || t("common.untitled");
              const path = joinFolder(selectedFolderPath, name);
              const created = await localVault.createNote(
                path,
                template ?? null,
              );
              if (selectedFolderPath) {
                setExpandedFolders((prev) =>
                  new Set(prev).add(selectedFolderPath),
                );
              }
              await refreshNotes(created.path);
              await openNote(created.path);
              setMainMode("note");
            },
            openDaily: async () => {
              handleDailyNoteRef.current();
            },
            appendToNote: async (path, markdown) => {
              const cleaned = path.trim().replace(/\\/g, "/");
              if (!cleaned) throw new Error(t("assist.actionsBadPath"));
              let body: string;
              try {
                body = await localVault.readNote(cleaned);
              } catch {
                throw new Error(
                  t("commands.noteNotFound", { query: cleaned }),
                );
              }
              const next = body.endsWith("\n")
                ? `${body}${markdown.trim()}\n`
                : `${body}\n\n${markdown.trim()}\n`;
              await localVault.writeNote(cleaned, next);
              await refreshNotes(cleaned);
              if (activePathRef.current === cleaned) {
                setContent(next);
                setDirty(false);
              }
            },
            addChecklistItem: async (path, label, dueIso) => {
              const cleaned = path.trim().replace(/\\/g, "/");
              if (!cleaned) throw new Error(t("assist.actionsBadPath"));
              const text = label.trim();
              if (!text) throw new Error(t("assist.actionsBadLabel"));
              let line = `- [ ] ${text}`;
              const due = dueIso?.trim();
              if (due) line += ` @due(${due})`;
              let body: string;
              try {
                body = await localVault.readNote(cleaned);
              } catch {
                throw new Error(
                  t("commands.noteNotFound", { query: cleaned }),
                );
              }
              const next = body.endsWith("\n")
                ? `${body}${line}\n`
                : `${body}\n${line}\n`;
              await localVault.writeNote(cleaned, next);
              await refreshNotes(cleaned);
              if (activePathRef.current === cleaned) {
                setContent(next);
                setDirty(false);
              }
            },
          }}
          onWrapUnlinked={(hit) => {
            void handleWrapUnlinked(hit);
          }}
          isInboxNote={
            activeNote.path.replace(/\\/g, "/") ===
            inboxPath.replace(/\\/g, "/")
          }
          onFileInbox={(target, ctx) => {
            void fileInboxChunk(target, ctx);
          }}
        />
      ) : (
        <div className="editor-pane">
          <div className="editor-empty">
            <div className="editor-empty-inner">
              <BrandMark />
              <div className="muted">{t("vault.createNoteToStart")}</div>
              <div className="editor-empty-hint">{t("vault.emptyEditorHint")}</div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleNewNote}
              >
                {t("vault.newNote")}
              </button>
            </div>
          </div>
        </div>
      )}
      </ErrorBoundary>

      {quickOpenOpen && (
        <QuickOpen
          notes={notes}
          onClose={() => setQuickOpenOpen(false)}
          onSelect={(path) => {
            setQuickOpenOpen(false);
            void (async () => {
              await persist();
              await openNote(path);
            })();
          }}
        />
      )}

      {searchOpen && (
        <SearchPanel
          corpus={corpus}
          index={index}
          tasks={allTasks}
          events={allEvents}
          currentVaultPath={vaultPath}
          initialQuery={searchInitialQuery}
          onQueryChange={setLastSearchQuery}
          onSaveSearch={(q) => void saveSearchPreset(q)}
          onClose={() => {
            setSearchOpen(false);
            setSearchInitialQuery("");
          }}
          onSelect={(path, lineIndex, hitVault) => {
            setSearchOpen(false);
            setSearchInitialQuery("");
            void (async () => {
              const foreign =
                hitVault &&
                hitVault.replace(/\\/g, "/").replace(/\/$/, "") !==
                  vaultPath.replace(/\\/g, "/").replace(/\/$/, "");
              if (foreign && hitVault) {
                sessionStorage.setItem(
                  "fmn-pending-note",
                  JSON.stringify({
                    vault: hitVault,
                    path,
                    line: lineIndex,
                  }),
                );
                await persist();
                onSwitchVault(hitVault);
                return;
              }
              await persist();
              await openNote(path, { line: lineIndex });
            })();
          }}
        />
      )}

      {commandOpen && (
        <CommandOverlay
          ref={commandOverlayRef}
          uiLocale={uiLocale}
          vaultPath={vaultPath}
          autoStartListen={commandPtt}
          onClose={() => {
            setCommandPtt(false);
            commandPttHeld.current = false;
            setCommandOpen(false);
          }}
          onMessage={(msg) => {
            setError(null);
            setOkMsg(msg, 2800);
          }}
          onError={setError}
          handlers={{
            createNote: async (title, template) => {
              await persist();
              const name = title?.trim() || t("common.untitled");
              const path = joinFolder(selectedFolderPath, name);
              const created = await localVault.createNote(
                path,
                template ?? null,
              );
              if (selectedFolderPath) {
                setExpandedFolders((prev) =>
                  new Set(prev).add(selectedFolderPath),
                );
              }
              await refreshNotes(created.path);
              await openNote(created.path);
              setMainMode("note");
            },
            openNote: async (query) => {
              const q = query.trim().toLowerCase();
              const hit =
                notesRef.current.find(
                  (n) =>
                    n.path.toLowerCase() === q ||
                    n.name.toLowerCase() === q ||
                    n.name.toLowerCase().replace(/\.md$/i, "") === q,
                ) ??
                notesRef.current.find(
                  (n) =>
                    n.path.toLowerCase().includes(q) ||
                    n.name.toLowerCase().includes(q),
                );
              if (!hit) throw new Error(t("commands.noteNotFound", { query }));
              await persist();
              await openNote(hit.path);
              setMainMode("note");
            },
            openDaily: async () => {
              handleDailyNoteRef.current();
            },
            openWeekly: async () => {
              await openOrCreateWeeklyNote();
            },
            quickCapture: async (text) => {
              await persist();
              const result = await quickCapture(text, "needle");
              await refreshNotes(result.path);
              await openNote(result.path);
              setMainMode("note");
            },
            clipWebPage: async (url) => {
              if (!/^https?:\/\//i.test(url.trim())) throw new Error(t("clip.badUrl"));
              await clipWebPage(url.trim());
            },
            searchVault: async (query) => {
              setSearchInitialQuery(query);
              setSearchOpen(true);
              setMainMode("note");
            },
            openInbox: () => {
              openInboxGlobal();
              setMainMode("note");
            },
            openCalendar: () => setMainMode("calendar"),
            openFocus: () => setMainMode("focus"),
            openSettings: () => setMainMode("settings"),
            openLibrary: () => setMainMode("library"),
            openReview: () => setMainMode("review"),
            openSync: () => setMainMode("sync"),
            startFocus: (args) => {
              const kind = args?.kind ?? "countdown";
              const ms = durationMsFromArgs({
                minutes: args?.minutes,
                seconds: args?.seconds,
                defaultMinutes: 25,
              });
              const breakMs =
                args?.breakMinutes != null
                  ? args.breakMinutes * 60_000
                  : undefined;
              const api = getFocusControl();
              setMainMode("focus");
              if (api) {
                if (kind === "pomodoro") api.startPomodoro(ms, breakMs);
                else if (kind === "stopwatch") api.startStopwatch();
                else api.startCountdown(ms, activePathRef.current);
                return;
              }
              setFocusLaunch({
                action:
                  kind === "pomodoro"
                    ? "start_pomodoro"
                    : kind === "stopwatch"
                      ? "start_stopwatch"
                      : "start_countdown",
                kind,
                initialMs: ms,
                targetMs: ms,
                workMs: ms,
                breakMs,
                linkedNotePath: activePathRef.current,
                autoStartCountdown: kind === "countdown",
              });
            },
            pauseFocus: (args) => {
              const label = args?.label?.trim() || null;
              const api = getFocusControl();
              setMainMode("focus");
              if (api) {
                api.pauseByLabel(label);
                return;
              }
              setFocusLaunch({ action: "pause_primary", label });
            },
            resumeFocus: (args) => {
              const label = args?.label?.trim() || null;
              const api = getFocusControl();
              setMainMode("focus");
              if (api) {
                api.resumeByLabel(label);
                return;
              }
              setFocusLaunch({ action: "resume_primary", label });
            },
            resetFocus: (args) => {
              const label = args?.label?.trim() || null;
              const api = getFocusControl();
              setMainMode("focus");
              if (api) {
                api.resetByLabel(label);
                return;
              }
              setFocusLaunch({ action: "reset_primary", label });
            },
            addFocusTimer: (args) => {
              const kind = args?.kind ?? "countdown";
              const ms =
                args?.minutes != null
                  ? durationMsFromArgs({
                      minutes: args.minutes,
                      defaultMinutes: 25,
                    })
                  : undefined;
              const label = args?.label?.trim() || null;
              const api = getFocusControl();
              setMainMode("focus");
              if (api) {
                api.addTimer(kind, { targetMs: ms, workMs: ms, label });
                return;
              }
              setFocusLaunch({
                action: "add_timer",
                kind,
                targetMs: ms,
                workMs: ms,
                label,
              });
            },
            addCalendarEvent: async ({ title, date, time, recurrence }) => {
              const trimmed = title.trim();
              if (!trimmed) throw new Error(t("commands.eventNeedsTitle"));
              let day = dayKey(new Date());
              if (date != null && String(date).trim()) {
                const raw = String(date).trim();
                if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || !dueIsoToDate(raw)) {
                  throw new Error(t("commands.eventBadDate"));
                }
                day = raw;
              }
              let startIso = day;
              if (time) {
                if (!/^\d{1,2}:\d{2}$/.test(time.trim())) {
                  throw new Error(t("commands.eventBadTime"));
                }
                const [hh, mm] = time.trim().split(":");
                startIso = `${day} ${String(Number(hh)).padStart(2, "0")}:${mm}`;
                if (!dueIsoToDate(startIso)) {
                  throw new Error(t("commands.eventBadTime"));
                }
              }
              await appendDailyEvent(dailyEventApi(), {
                dayKey: day,
                startIso,
                title: trimmed,
                recurrence: recurrence ?? null,
              });
              setExpandedFolders((prev) => new Set(prev).add("Daily"));
              setMainMode("calendar");
            },
            updateCalendarEvent: async ({
              title,
              date,
              newTitle,
              newDate,
              newTime,
              recurrence,
            }) => {
              const trimmed = title.trim();
              if (!trimmed) throw new Error(t("commands.eventNeedsTitle"));
              if (date != null && String(date).trim()) {
                const raw = String(date).trim();
                if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || !dueIsoToDate(raw)) {
                  throw new Error(t("commands.eventBadDate"));
                }
              }
              const matches = preferExactTitle(
                findCalendarEvents(
                  eventsRef.current,
                  trimmed,
                  date ?? null,
                ),
                trimmed,
              );
              if (matches.length === 0) {
                throw new Error(
                  t("commands.eventNotFound", { title: trimmed }),
                );
              }
              if (matches.length > 1 && !(date && String(date).trim())) {
                throw new Error(
                  t("commands.eventAmbiguous", {
                    title: trimmed,
                    count: matches.length,
                  }),
                );
              }
              const target = matches[0];
              if (!target.notePath) {
                throw new Error(
                  t("commands.eventNotFound", { title: trimmed }),
                );
              }
              const day =
                (newDate && String(newDate).trim()) ||
                target.startIso.slice(0, 10);
              if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !dueIsoToDate(day)) {
                throw new Error(t("commands.eventBadDate"));
              }
              const existingTime = target.startIso.match(/(\d{2}:\d{2})$/)?.[1];
              let startIso = day;
              const timeRaw =
                newTime != null && String(newTime).trim()
                  ? String(newTime).trim()
                  : existingTime;
              if (timeRaw) {
                if (!/^\d{1,2}:\d{2}$/.test(timeRaw)) {
                  throw new Error(t("commands.eventBadTime"));
                }
                const [hh, mm] = timeRaw.split(":");
                startIso = `${day} ${String(Number(hh)).padStart(2, "0")}:${mm}`;
                if (!dueIsoToDate(startIso)) {
                  throw new Error(t("commands.eventBadTime"));
                }
              }
              let nextRecurrence: RecurrenceFreq | null = target.recurrence;
              if (recurrence === "none") nextRecurrence = null;
              else if (
                recurrence === "day" ||
                recurrence === "week" ||
                recurrence === "month"
              ) {
                nextRecurrence = recurrence;
              }
              const nextTitle =
                newTitle != null && String(newTitle).trim()
                  ? String(newTitle).trim()
                  : target.title;
              await updateEventAtLine(dailyEventApi(), {
                event: target,
                startIso,
                title: nextTitle,
                recurrence: nextRecurrence,
                endTime: target.endTime ?? null,
              });
              setMainMode("calendar");
            },
            deleteCalendarEvent: async ({ title, date }) => {
              const trimmed = title.trim();
              if (!trimmed) throw new Error(t("commands.eventNeedsTitle"));
              if (date != null && String(date).trim()) {
                const raw = String(date).trim();
                if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || !dueIsoToDate(raw)) {
                  throw new Error(t("commands.eventBadDate"));
                }
              }
              const matches = preferExactTitle(
                findCalendarEvents(
                  eventsRef.current,
                  trimmed,
                  date ?? null,
                ),
                trimmed,
              );
              if (matches.length === 0) {
                throw new Error(
                  t("commands.eventNotFound", { title: trimmed }),
                );
              }
              if (matches.length > 1 && !(date && String(date).trim())) {
                throw new Error(
                  t("commands.eventAmbiguous", {
                    title: trimmed,
                    count: matches.length,
                  }),
                );
              }
              const target = matches[0];
              if (!target.notePath) {
                throw new Error(
                  t("commands.eventNotFound", { title: trimmed }),
                );
              }
              await persist();
              const current = await localVault.readNote(target.notePath);
              let next = setEventOnLine(
                current,
                target.lineIndex,
                null,
              );
              next = dropEmptyEventLine(next, target.lineIndex);
              if (activePathRef.current === target.notePath) {
                onContentChange(next);
              } else {
                await localVault.writeNote(target.notePath, next);
              }
              await refreshNotes(target.notePath);
              setMainMode("calendar");
            },
            syncNow: async () => {
              await persist();
              await githubSync();
              setMainMode("sync");
            },
            exportPdf: async () => {
              const note = notesRef.current.find(
                (n) => n.path === activePathRef.current,
              );
              if (!note) throw new Error(t("commands.exportNeedsNote"));
              await persist();
              await printNoteAsPdf(note.name, contentRef.current, {
                notes: notesRef.current,
                bodies: bodiesFromCorpus(corpus),
                corpus,
                index,
                tasks: allTasks,
                events: allEvents,
              });
            },
            exportHtml: async () => {
              const note = notesRef.current.find(
                (n) => n.path === activePathRef.current,
              );
              if (!note) throw new Error(t("commands.exportNeedsNote"));
              await persist();
              await exportNoteAsHtml(note.name, contentRef.current, {
                notes: notesRef.current,
                bodies: bodiesFromCorpus(corpus),
                corpus,
                index,
                tasks: allTasks,
                events: allEvents,
              });
            },
            exportDocx: async () => {
              const note = notesRef.current.find(
                (n) => n.path === activePathRef.current,
              );
              if (!note) throw new Error(t("commands.exportNeedsNote"));
              await persist();
              await exportNoteAsDocx(note.name, contentRef.current);
            },
            readAloud: async (action) => {
              const act = (action ?? "start").toLowerCase();
              if (act === "stop") {
                await stopReadAloud();
                return;
              }
              if (!activePathRef.current) {
                throw new Error(t("commands.exportNeedsNote"));
              }
              setMainMode("note");
              const mode =
                act === "selection"
                  ? "selection"
                  : act === "from_cursor" || act === "from-cursor"
                    ? "fromCursor"
                    : "note";
              const ok = await startReadAloud(contentRef.current, mode);
              if (!ok) {
                const err = readAloudPlayer.snapshot().error;
                if (err === "no-voice" || err === "sidecar-missing") {
                  setSettingsFocusSection("readAloud");
                  setMainMode("settings");
                  setError(t("readAloud.needVoice"));
                } else if (err === "empty") {
                  setError(t("readAloud.empty"));
                }
              }
            },
          }}
        />
      )}

      {inboxOpen && (
        <TaskInbox
          tasks={inboxTasks}
          scopeLabel={inboxScopeLabel}
          onClose={closeInbox}
          onSelect={(task) => {
            closeInbox();
            void (async () => {
              if (!task.notePath) return;
              await persist();
              await openNote(task.notePath, { line: task.lineIndex });
            })();
          }}
        />
      )}

      {shortcutsOpen && (
        <ShortcutsHelp onClose={() => setShortcutsOpen(false)} />
      )}

      {switcherOpen && (
        <VaultSwitcher
          currentPath={vaultPath}
          onClose={() => setSwitcherOpen(false)}
          onSwitch={(path) => void handleSwitchVault(path)}
        />
      )}

      {dialog}
      <ClipPreview onSave={(clip) => saveClip(clip)} onError={setError} />

      {editingPerspective && (
        <SpaceEditModal
          perspective={editingPerspective}
          currentMainMode={mainMode}
          onClose={() => setEditingPerspective(null)}
          onSave={(patch) => void updatePerspective(editingPerspective.id, patch)}
        />
      )}

      {whatsNewSections && whatsNewSections.length > 0 && (
        <WhatsNewModal
          version={whatsNewVersion}
          sections={whatsNewSections}
          onDismiss={() => {
            setWhatsNewSections(null);
            void setLastSeenVersion(whatsNewVersion);
          }}
        />
      )}

      <Toast
        error={error}
        ok={okMsg}
        onDismissError={() => setError(null)}
        crash={crash}
        onDismissCrash={() => setCrash(null)}
        onOpenCrashLog={() => {
          if (!crash) return;
          void revealPath(crash.path).catch((e) =>
            setError(e instanceof Error ? e.message : String(e)),
          );
        }}
        onCopyCrash={() => {
          if (!crash) return;
          void readCrashLog(crash.path)
            .then((text) => navigator.clipboard.writeText(text))
            .then(() => setOkMsg(t("errors.copyDetails")))
            .catch((e) =>
              setError(e instanceof Error ? e.message : String(e)),
            );
        }}
      />
    </div>
  );
}
