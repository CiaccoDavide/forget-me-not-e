import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type {
  MediaEntry,
  NoteEntry,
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

export const localVault: VaultBackend = {
  listNotes: () => invoke<NoteEntry[]>("list_notes"),
  readNote: (path) => invoke<string>("read_note", { path }),
  writeNote: (path, content) => invoke("write_note", { path, content }),
  createNote: (path) => invoke<NoteEntry>("create_note", { path }),
  deleteNote: (path) => invoke("delete_note", { path }),
  renameNote: (from, to) => invoke<NoteEntry>("rename_note", { from, to }),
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

export function deleteMedia(path: string): Promise<void> {
  return localVault.deleteMedia(path);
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

export async function closeVault(): Promise<void> {
  await invoke("close_vault");
}

export function getVaultPath(): Promise<string | null> {
  return invoke<string | null>("get_vault_path");
}

export function getLastVault(): Promise<string | null> {
  return invoke<string | null>("get_last_vault");
}

export function readSettings(): Promise<VaultSettings> {
  return invoke<VaultSettings>("read_settings");
}

export function writeSettings(settings: VaultSettings): Promise<void> {
  return invoke("write_settings", { settings });
}

export async function mediaSrc(relativePath: string): Promise<string> {
  const absolute = await invoke<string>("resolve_media_path", {
    relative: relativePath,
  });
  return convertFileSrc(absolute);
}
