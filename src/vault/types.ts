export type NoteEntry = {
  path: string;
  name: string;
  modifiedMs?: number | null;
};

export type MediaEntry = {
  path: string;
  name: string;
  sizeBytes: number;
  modifiedMs?: number | null;
};

export type VaultSettings = {
  lastNote?: string | null;
  /** Default false — schedule GitHub sync after debounced note saves. */
  autoSyncOnSave?: boolean | null;
};

/** Local vault IO. GitHub sync later swaps a SyncBackend, not this editor surface. */
export type VaultBackend = {
  listNotes(): Promise<NoteEntry[]>;
  readNote(path: string): Promise<string>;
  writeNote(path: string, content: string): Promise<void>;
  createNote(path: string): Promise<NoteEntry>;
  deleteNote(path: string): Promise<void>;
  renameNote(from: string, to: string): Promise<NoteEntry>;
  importMedia(bytes: Uint8Array, suggestedName?: string): Promise<string>;
  listMedia(): Promise<MediaEntry[]>;
  deleteMedia(path: string): Promise<void>;
};

/** GitHub sync is implemented via Sync panel + Rust github_* commands (not a VaultBackend). */
export type SyncBackend = "github-device-flow";

/** Deferred: S3 / FTP upload for media with optional remote URL map. */
export type MediaRemote = never;
