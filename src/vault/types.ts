export type NoteEntry = {
  path: string;
  name: string;
  modifiedMs?: number | null;
};

export type TrashItem = {
  id: string;
  originalPath: string;
  name: string;
  deletedAtMs: number;
};

export type MediaEntry = {
  path: string;
  name: string;
  sizeBytes: number;
  modifiedMs?: number | null;
  /** Public URL after S3 upload (from vault settings map). */
  remoteUrl?: string | null;
};

export type EditorViewMode = "edit" | "split" | "preview";

export type CalendarViewMode = "month" | "week" | "day";

export type NoteTemplateEntry = {
  id: string;
  name: string;
  body: string;
};

export type SavedSearch = {
  id: string;
  name: string;
  query: string;
};

/** Main pane mode stored on a perspective / desk (optional). */
export type PerspectiveMainMode =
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
  | "news"
  | "weather"
  | "relax";

export type Perspective = {
  id: string;
  name: string;
  filter: string;
  tagFilter?: string | null;
  categoryFilter?: string | null;
  selectedFolderPath?: string | null;
  expandedFolders: string[];
  /** Hex accent for desk chrome; null = theme accent. */
  accent?: string | null;
  /** Allowlisted Lucide icon id (e.g. Briefcase). */
  icon?: string | null;
  /** ⌘⌃N / Ctrl+Alt+N slot 1–9. */
  shortcutSlot?: number | null;
  /** Restore this main pane mode when the desk is applied. */
  mainMode?: PerspectiveMainMode | null;
};

export type VaultSettings = {
  lastNote?: string | null;
  /** Default false — schedule GitHub sync after debounced note saves. */
  autoSyncOnSave?: boolean | null;
  /** Default "split". */
  editorViewMode?: EditorViewMode | null;
  /** Default `# {{title}}\n\n`. `{{title}}` → note stem. Legacy single template. */
  noteTemplate?: string | null;
  /** Named templates (preferred). */
  noteTemplates?: NoteTemplateEntry[] | null;
  /** Default template id within noteTemplates. */
  defaultNoteTemplateId?: string | null;
  /** Per-purpose template ids (#116). */
  dailyNoteTemplateId?: string | null;
  weeklyNoteTemplateId?: string | null;
  quickCaptureTemplateId?: string | null;
  clippingTemplateId?: string | null;
  /** Default "modified". */
  noteSort?: NoteSort | null;
  /** Editor font size in px. Default 13.5. */
  fontSize?: number | null;
  /** Tab width in spaces. Default 2. */
  tabWidth?: number | null;
  /** Auto-save debounce in ms. Default 500. */
  saveDebounceMs?: number | null;
  /** Default "month". */
  calendarView?: CalendarViewMode | null;
  /** Local git author name for vault sync commits. */
  gitUserName?: string | null;
  /** Local git author email for vault sync commits. */
  gitUserEmail?: string | null;
  /** Pinned note paths (vault-relative). */
  pinnedNotes?: string[] | null;
  /** Named ⌘⇧F query presets. */
  savedSearches?: SavedSearch[] | null;
  /** Named sidebar layouts (filters + folders). */
  perspectives?: Perspective[] | null;
  /** Last applied perspective id. */
  activePerspectiveId?: string | null;
  /** Default true — auto-save Assist chats under `.forgetmenote/assist/`. */
  assistPersistConversations?: boolean | null;
  /** Opt-in semantic vault index for Assist retrieval (#110). Default off. */
  semanticIndex?: boolean | null;
  /** S3 bucket for remote media (AWS CLI). */
  mediaS3Bucket?: string | null;
  /** Key prefix inside the bucket (default media/). */
  mediaS3Prefix?: string | null;
  /** Optional AWS region for the CLI. */
  mediaS3Region?: string | null;
  /** Public base URL for uploaded objects. */
  mediaUrlBase?: string | null;
  /** Vault-relative media path → public URL. */
  mediaRemoteUrls?: Record<string, string> | null;
  /** Inbox note path (default Inbox.md). */
  inboxPath?: string | null;
  /** When true, quick capture appends to inbox instead of Capture/ dated files. */
  captureToInbox?: boolean | null;
  /** When filing from Inbox, append [[Inbox]] (or stem) backlink (default true). */
  inboxFileBacklink?: boolean | null;
  /** Stamp source/capturedAt on captures (default true). */
  captureStampSource?: boolean | null;
  /** Include frontmost app name when stamping (default false). */
  captureStampFrontApp?: boolean | null;
  /** Morning brief: On this day section (default true) (#120). */
  briefOnThisDay?: boolean | null;
  /** Morning brief: Rediscover section (default false) (#120). */
  briefRediscover?: boolean | null;
  /** Muted resurface note paths (vault-relative) (#120). */
  briefMutedNotes?: string[] | null;
  /** Getting-started card dismissed for this vault (#121). */
  onboardingDismissed?: boolean | null;
  /** User opened Quick open / Command overlay at least once (#121). */
  onboardingUsedCommands?: boolean | null;
  /** Preview-only readable mode (default false). */
  readableMode?: boolean | null;
  /** Distraction-free Zen writing mode (default false). */
  zenMode?: boolean | null;
  /** Center caret while typing in Zen (default true when Zen first enabled). */
  zenTypewriter?: boolean | null;
  /** When true, checking a board-linked checklist moves the card to Done. */
  boardCompleteToDone?: boolean | null;
  /** Preferred Read aloud Voice id per language code (#88). */
  ttsVoiceByLang?: Record<string, string> | null;
  /** Preferred speaker id per Voice id (#88). */
  ttsSpeakerByVoice?: Record<string, number> | null;
  /** Default Read aloud speed (0.75–2). Default 1. */
  ttsSpeed?: number | null;
  /** Speak fenced code instead of skipping. Default false. */
  ttsReadCode?: boolean | null;
  /** Longer pauses between paragraphs. Default true. */
  ttsPauseParagraphs?: boolean | null;
};

export type AssistThreadMessage = {
  role: string;
  content: string;
  selectionAction?: boolean | null;
};

export type AssistThread = {
  version: number;
  updatedAt: string;
  title?: string | null;
  useWeb: boolean;
  useVault: boolean;
  draft: string;
  messages: AssistThreadMessage[];
};

export type AssistThreadSummary = {
  id: string;
  title: string;
  updatedAt: string;
  messageCount: number;
};

export type NoteHistoryEntry = {
  id: string;
  savedAtMs: number;
  preview: string;
};

export type {
  AppTheme,
  EditorFontId,
  UiFontId,
} from "../app/appearance";
export {
  normalizeEditorFont,
  normalizeTheme,
  normalizeUiFont,
} from "../app/appearance";

export function normalizeFontSize(value: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 13.5;
  return Math.min(22, Math.max(11, value));
}

export function normalizeTabWidth(value: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 2;
  return Math.min(8, Math.max(2, Math.round(value)));
}

export function normalizeSaveDebounceMs(
  value: number | null | undefined,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 500;
  return Math.min(5000, Math.max(150, Math.round(value)));
}

export type NoteSort = "name" | "modified";

export const DEFAULT_NOTE_TEMPLATE = "# {{title}}\n\n";

export function normalizeNoteTemplates(
  settings: Pick<
    VaultSettings,
    "noteTemplate" | "noteTemplates" | "defaultNoteTemplateId"
  >,
): { templates: NoteTemplateEntry[]; defaultId: string } {
  const existing = (settings.noteTemplates ?? []).filter(
    (t) => t && typeof t.id === "string" && t.name.trim(),
  );
  if (existing.length > 0) {
    const defaultId =
      existing.find((t) => t.id === settings.defaultNoteTemplateId)?.id ??
      existing[0]!.id;
    return { templates: existing, defaultId };
  }
  const body =
    settings.noteTemplate?.trim() || DEFAULT_NOTE_TEMPLATE;
  const id = "default";
  return {
    templates: [{ id, name: "Default", body }],
    defaultId: id,
  };
}

export function normalizeEditorViewMode(
  value: string | null | undefined,
): EditorViewMode {
  if (value === "edit" || value === "split" || value === "preview") return value;
  return "split";
}

export function normalizeNoteSort(
  value: string | null | undefined,
): NoteSort {
  if (value === "name" || value === "modified") return value;
  return "modified";
}

/** Local vault IO. GitHub sync later swaps a SyncBackend, not this editor surface. */
export type VaultBackend = {
  listNotes(): Promise<NoteEntry[]>;
  listFolders(): Promise<string[]>;
  readNote(path: string): Promise<string>;
  /** Batch read; `null` for notes that couldn't be read. */
  readNotes?(paths: string[]): Promise<(string | null)[]>;
  writeNote(path: string, content: string): Promise<void>;
  createNote(
    path: string,
    template?: string | null,
    /** Pre-rendered body (#116); when set, skips Rust {{title}}-only path. */
    body?: string | null,
  ): Promise<NoteEntry>;
  createFolder(path: string): Promise<string>;
  deleteNote(path: string): Promise<void>;
  renameNote(from: string, to: string): Promise<NoteEntry>;
  duplicateNote(from: string, to: string): Promise<NoteEntry>;
  importMedia(bytes: Uint8Array, suggestedName?: string): Promise<string>;
  listMedia(): Promise<MediaEntry[]>;
  deleteMedia(path: string): Promise<void>;
};

/** GitHub sync is implemented via Sync panel + Rust github_* commands (not a VaultBackend). */
export type SyncBackend = "github-device-flow";

/** S3 remote media via AWS CLI + vault URL map. */
export type MediaRemote = "s3-aws-cli";

export type MediaRemoteStatus = {
  configured: boolean;
  bucket: string | null;
  prefix: string;
  region: string | null;
  urlBase: string | null;
  awsCliPresent: boolean;
};

export type MediaUploadResult = {
  path: string;
  remoteUrl: string;
  s3Uri: string;
};
