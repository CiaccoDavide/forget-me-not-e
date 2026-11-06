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
};

export type EditorViewMode = "edit" | "split" | "preview";

export type CalendarViewMode = "month" | "week" | "day";

export type VaultSettings = {
  lastNote?: string | null;
  /** Default false — schedule GitHub sync after debounced note saves. */
  autoSyncOnSave?: boolean | null;
  /** Default "split". */
  editorViewMode?: EditorViewMode | null;
  /** Default `# {{title}}\n\n`. `{{title}}` → note stem. */
  noteTemplate?: string | null;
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
};

export type AppTheme = "dark" | "light";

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

export function normalizeTheme(value: string | null | undefined): AppTheme {
  return value === "light" ? "light" : "dark";
}

export type NoteSort = "name" | "modified";

export const DEFAULT_NOTE_TEMPLATE = "# {{title}}\n\n";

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
  writeNote(path: string, content: string): Promise<void>;
  createNote(path: string): Promise<NoteEntry>;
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

/** Deferred: S3 / FTP upload for media with optional remote URL map. */
export type MediaRemote = never;
