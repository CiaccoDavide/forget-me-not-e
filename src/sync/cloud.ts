import { invoke } from "@tauri-apps/api/core";

/** Cloud-folder mode (#31): the OS sync client moves files; we surface its conflicts. */
export type CloudProvider = "icloud" | "dropbox" | "syncthing" | "onedrive" | "googleDrive";

export type CloudConflict = { copy: string; original: string; originalExists: boolean };

export type CloudStatus = {
  provider: CloudProvider | null;
  gitInside: boolean;
  conflicts: CloudConflict[];
  placeholders: string[];
};

export type CloudResolution = "keepOriginal" | "keepCopy" | "keepBoth";

export const PROVIDER_NAMES: Record<CloudProvider, string> = {
  icloud: "iCloud Drive",
  dropbox: "Dropbox",
  syncthing: "Syncthing",
  onedrive: "OneDrive",
  googleDrive: "Google Drive",
};

export function cloudStatus(): Promise<CloudStatus> {
  return invoke<CloudStatus>("cloud_status");
}

export function cloudResolveConflict(copy: string, original: string, resolution: CloudResolution): Promise<CloudStatus> {
  return invoke<CloudStatus>("cloud_resolve_conflict", { copy, original, resolution });
}

export function cloudDownload(paths: string[]): Promise<number> {
  return invoke<number>("cloud_download", { paths });
}
