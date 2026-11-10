import { invoke } from "@tauri-apps/api/core";

/** Ids of downloads that go through the shared downloader (#71). */
export type ModelDownloadId = "assist-model" | "whisper-model";

/** Cancel a running model download; the partial file is kept for resuming. */
export function cancelModelDownload(id: ModelDownloadId): Promise<boolean> {
  return invoke<boolean>("cancel_model_download", { id });
}
