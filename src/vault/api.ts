import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type {
  AssistThread,
  AssistThreadSummary,
  MediaEntry,
  MediaRemoteStatus,
  MediaUploadResult,
  NoteEntry,
  NoteHistoryEntry,
  TrashItem,
  VaultBackend,
  VaultSettings,
} from "./types";

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Files that were unreadable at load and reset to defaults (drained). */
export const recoveredFiles = () => invoke<string[]>("recovered_files");

export type CrashReport = {
  path: string;
  summary: string;
  at: string;
};

/** Pending crash notice from the previous run (drained) (#91). */
export const takePendingCrash = () =>
  invoke<CrashReport | null>("take_pending_crash");

export const readCrashLog = (path: string) =>
  invoke<string>("read_crash_log", { path });

export const localVault: VaultBackend = {
  listNotes: () => invoke<NoteEntry[]>("list_notes"),
  listFolders: () => invoke<string[]>("list_folders"),
  readNote: (path) => invoke<string>("read_note", { path }),
  readNotes: (paths) => invoke<(string | null)[]>("read_notes", { paths }),
  writeNote: (path, content) => invoke("write_note", { path, content }),
  createNote: (path, template, body) =>
    invoke<NoteEntry>("create_note", {
      path,
      template: template ?? null,
      body: body ?? null,
    }),
  createFolder: (path) => invoke<string>("create_folder", { path }),
  deleteNote: (path) => invoke("delete_note", { path }),
  renameNote: (from, to) => invoke<NoteEntry>("rename_note", { from, to }),
  duplicateNote: (from, to) =>
    invoke<NoteEntry>("duplicate_note", { from, to }),
  importMedia: async (bytes, suggestedName) =>
    invoke<string>("import_media", {
      dataBase64: toBase64(bytes),
      suggestedName: suggestedName ?? null,
    }),
  listMedia: () => invoke<MediaEntry[]>("list_media"),
  deleteMedia: (path) => invoke("delete_media", { path }),
};

export function listMedia(): Promise<MediaEntry[]> {
  return localVault.listMedia();
}

export function listNotesAt(vaultPath: string): Promise<NoteEntry[]> {
  return invoke<NoteEntry[]>("list_notes_at", { vaultPath });
}

export function readNoteAt(vaultPath: string, path: string): Promise<string> {
  return invoke<string>("read_note_at", { vaultPath, path });
}

/** List files under `rootPath/relDir` (recursive). Empty if the dir is missing. */
export function listFilesUnder(
  rootPath: string,
  relDir: string,
): Promise<string[]> {
  return invoke<string[]>("list_files_under", { rootPath, relDir });
}

export function importMediaPath(absPath: string): Promise<string> {
  return invoke<string>("import_media_path", { path: absPath });
}

export function listMediaWithRemote(): Promise<MediaEntry[]> {
  return invoke<MediaEntry[]>("list_media_with_remote");
}

export function mediaRemoteStatus(): Promise<MediaRemoteStatus> {
  return invoke<MediaRemoteStatus>("media_remote_status");
}

export function uploadMediaToS3(path: string): Promise<MediaUploadResult> {
  return invoke<MediaUploadResult>("upload_media_to_s3", { path });
}

export function listTrash(): Promise<TrashItem[]> {
  return invoke<TrashItem[]>("list_trash");
}

export function restoreNote(id: string): Promise<NoteEntry> {
  return invoke<NoteEntry>("restore_note", { id });
}

export function purgeTrashNote(id: string): Promise<void> {
  return invoke("purge_trash_note", { id });
}

export function emptyTrash(): Promise<void> {
  return invoke("empty_trash");
}

export function deleteMedia(path: string): Promise<void> {
  return localVault.deleteMedia(path);
}

/** Soft-delete any vault-relative file into trash (notes or media). */
export function trashPath(path: string): Promise<void> {
  return invoke("trash_path", { path });
}

export async function openVault(path: string): Promise<string> {
  const opened = await invoke<string>("open_vault", { path });
  await invoke("set_last_vault", { path: opened });
  return opened;
}

export async function createVault(path: string): Promise<string> {
  const created = await invoke<string>("create_vault", { path });
  await invoke("set_last_vault", { path: created });
  return created;
}

/** Named vaults under the app data dir (Android / iOS — #138). */
export type ManagedVault = { name: string; path: string };

export function listManagedVaults(): Promise<ManagedVault[]> {
  return invoke("list_managed_vaults");
}

export async function createManagedVault(name: string): Promise<string> {
  const created = await invoke<string>("create_managed_vault", { name });
  await invoke("set_last_vault", { path: created });
  return created;
}

export async function openManagedVault(name: string): Promise<string> {
  const opened = await invoke<string>("open_managed_vault", { name });
  await invoke("set_last_vault", { path: opened });
  return opened;
}

export function deleteManagedVault(name: string): Promise<void> {
  return invoke("delete_managed_vault", { name });
}

/** Import a portable vault zip into a new managed vault (#145). */
export async function importManagedVaultZip(
  name: string,
  source: string,
): Promise<string> {
  const opened = await invoke<string>("import_managed_vault_zip", {
    name,
    source,
  });
  await invoke("set_last_vault", { path: opened });
  return opened;
}

export async function closeVault(): Promise<void> {
  await invoke("close_vault");
}

export function getVaultPath(): Promise<string | null> {
  return invoke<string | null>("get_vault_path");
}

export function getLastVault(): Promise<string | null> {
  return invoke<string | null>("get_last_vault");
}

export function getRecentVaults(): Promise<string[]> {
  return invoke<string[]>("get_recent_vaults");
}

export function removeRecentVault(path: string): Promise<void> {
  return invoke("remove_recent_vault", { path });
}

export function readSettings(): Promise<VaultSettings> {
  return invoke<VaultSettings>("read_settings");
}

/**
 * Update only the given top-level settings keys; the backend merges them under
 * a lock so concurrent updates never drop each other's changes (#48).
 */
export function patchSettings(patch: Partial<VaultSettings>): Promise<VaultSettings> {
  return invoke<VaultSettings>("patch_settings", { patch });
}

export function writeSettings(settings: VaultSettings): Promise<void> {
  return invoke("write_settings", { settings });
}

export function listNoteHistory(path: string): Promise<NoteHistoryEntry[]> {
  return invoke<NoteHistoryEntry[]>("list_note_history", { path });
}

export function readNoteHistory(
  path: string,
  snapshotId: string,
): Promise<string> {
  return invoke<string>("read_note_history", {
    path,
    snapshotId,
  });
}

export function restoreNoteHistory(
  path: string,
  snapshotId: string,
): Promise<string> {
  return invoke<string>("restore_note_history", {
    path,
    snapshotId,
  });
}

export async function mediaSrc(relativePath: string): Promise<string> {
  const absolute = await invoke<string>("resolve_media_path", {
    relative: relativePath,
  });
  return convertFileSrc(absolute);
}

export type QuickCaptureResult = { path: string; appended: boolean };

export function quickCapture(
  snippet?: string,
  source?: string,
): Promise<QuickCaptureResult> {
  return invoke<QuickCaptureResult>("quick_capture", {
    snippet: snippet ?? null,
    source: source ?? null,
  });
}

export function defaultInboxPath(settings: {
  inboxPath?: string | null;
}): string {
  const raw = settings.inboxPath?.trim().replace(/\\/g, "/") ?? "";
  if (!raw) return "Inbox.md";
  return raw.toLowerCase().endsWith(".md") ? raw : `${raw}.md`;
}

export function readAssistCurrent(): Promise<AssistThread | null> {
  return invoke<AssistThread | null>("read_assist_current");
}

export function writeAssistCurrent(thread: AssistThread): Promise<void> {
  return invoke("write_assist_current", { thread });
}

export function listAssistThreads(
  limit?: number,
): Promise<AssistThreadSummary[]> {
  return invoke<AssistThreadSummary[]>("list_assist_threads", {
    limit: limit ?? null,
  });
}

export function readAssistThread(id: string): Promise<AssistThread> {
  return invoke<AssistThread>("read_assist_thread", { id });
}

export function archiveAssistCurrent(): Promise<string | null> {
  return invoke<string | null>("archive_assist_current");
}

export function deleteAssistThread(id: string): Promise<void> {
  return invoke("delete_assist_thread", { id });
}

export type AssistRecipeDto = {
  id: string;
  title: string;
  prompt: string;
  mode: string;
};

export type AssistRecipesFileDto = {
  version: number;
  recipes: AssistRecipeDto[];
};

export function readAssistRecipes(): Promise<AssistRecipesFileDto> {
  return invoke<AssistRecipesFileDto>("read_assist_recipes");
}

export function writeAssistRecipes(file: AssistRecipesFileDto): Promise<void> {
  return invoke("write_assist_recipes", { file });
}

export function readAssistNoteMemory(path: string): Promise<string> {
  return invoke<string>("read_assist_note_memory", { path });
}

export function writeAssistNoteMemory(
  path: string,
  body: string,
): Promise<void> {
  return invoke("write_assist_note_memory", { path, body });
}

export function clearAssistNoteMemory(path: string): Promise<void> {
  return invoke("clear_assist_note_memory", { path });
}

/** Write a note and always snapshot its previous text to Note history (#106). */
export function writeNoteWithSnapshot(path: string, content: string): Promise<void> {
  return invoke("write_note", { path, content, snapshot: true });
}
