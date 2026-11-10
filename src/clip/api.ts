import { invoke } from "@tauri-apps/api/core";

/** Web clipper (#33). */
export type Clip = {
  title: string;
  source: string;
  author?: string | null;
  markdown: string;
};

export const READ_LATER_QUERY = "#read-later";

/** Fetch a page and extract its article (nothing is saved). */
export function clipFetch(url: string): Promise<Clip> {
  return invoke<Clip>("clip_fetch", { url });
}

/** Save to `Clippings/<title>.md`; returns the vault-relative path. */
export function clipSave(clip: Clip): Promise<string> {
  return invoke<string>("clip_save", { clip });
}

/** Clipboard text when it is a single http(s) link, else null. */
export function clipClipboardUrl(): Promise<string | null> {
  return invoke<string | null>("clip_clipboard_url");
}
