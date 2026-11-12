import { invoke } from "@tauri-apps/api/core";

/** News feeds (#76). Fetching happens in Rust; off until enabled. */
export type FeedSource = { url: string; title: string; topic: string };
export type NewsConfig = {
  enabled: boolean;
  refreshMinutes: number;
  feeds: FeedSource[];
  /** Morning brief headlines (#77). */
  briefHeadlines: boolean;
  briefCount: number;
  /** Discard remote thumbs larger than this many MB (1–64). */
  maxThumbMb: number;
};
export type NewsItem = {
  id: string;
  feedUrl: string;
  feedTitle: string;
  title: string;
  link?: string | null;
  summary: string;
  published?: number | null;
  read: boolean;
  /** Remote feed image URL (never loaded in the webview). */
  imageUrl?: string | null;
  /** Absolute cached path under `.forgetmenote/feeds/thumbs/` for convertFileSrc. */
  imagePath?: string | null;
};
export type NewsSnapshot = { config: NewsConfig; items: NewsItem[]; errors: Record<string, string> };

export const newsGet = () => invoke<NewsSnapshot>("news_get");
export const newsSetConfig = (config: NewsConfig) => invoke<NewsSnapshot>("news_set_config", { config });
export const newsRefresh = (force: boolean) => invoke<NewsSnapshot>("news_refresh", { force });
export const newsMarkRead = (ids: string[], read: boolean) => invoke<void>("news_mark_read", { ids, read });
export const newsStarterPack = () => invoke<FeedSource[]>("news_starter_pack");
export const newsImportOpml = (text: string) => invoke<FeedSource[]>("news_import_opml", { text });
export const newsExportOpml = () => invoke<string>("news_export_opml");
