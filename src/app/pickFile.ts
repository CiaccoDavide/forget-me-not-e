/**
 * File dialogs for export/import that run in Rust (#79). Only paths picked
 * here may be passed to `write_text_file` / `write_binary_file` /
 * `read_text_file`, so a compromised webview can't touch arbitrary files.
 */
import { invoke } from "@tauri-apps/api/core";

export type PickFilter = { name: string; extensions: string[] };
type PickOptions = {
  title?: string;
  defaultPath?: string;
  filters?: PickFilter[];
  multiple?: false;
  directory?: true;
};

function toRust(opts: PickOptions) {
  const filter = opts.filters?.[0];
  return {
    title: opts.title ?? null,
    defaultName: opts.defaultPath ?? null,
    filterName: filter?.name ?? null,
    extensions: filter?.extensions ?? [],
  };
}

/** Save dialog; resolves to the chosen path or null if cancelled. */
export function pickSavePath(opts: PickOptions): Promise<string | null> {
  return invoke<string | null>("pick_save_path", { options: toRust(opts) });
}

/** Open dialog for one file; resolves to the chosen path or null. */
export function pickOpenPath(opts: PickOptions): Promise<string | null> {
  return invoke<string | null>("pick_open_path", { options: toRust(opts) });
}

/** Folder dialog; resolves to the chosen folder or null. */
export function pickFolderPath(opts: PickOptions): Promise<string | null> {
  return invoke<string | null>("pick_folder_path", { options: toRust(opts) });
}
