import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { guardModelDownload } from "../app/downloadGuard";
import { t } from "../i18n";

export type WhisperStatus = {
  ready: boolean;
  modelPath: string | null;
  sidecarPresent: boolean;
  modelPresent: boolean;
  language: string;
  size: string;
  modelName: string;
};

export function whisperStatus(): Promise<WhisperStatus> {
  return invoke<WhisperStatus>("whisper_status");
}

export async function ensureWhisperModel(): Promise<WhisperStatus> {
  // Phones on mobile data ask before the download (#186).
  const status = await whisperStatus().catch(() => null);
  if (status && !status.modelPresent) {
    await guardModelDownload(
      t("downloads.dictationModel", { name: status.modelName || status.size }),
    );
  }
  return invoke<WhisperStatus>("ensure_whisper_model");
}

export function transcribeDictation(wavBase64: string): Promise<string> {
  return invoke<string>("transcribe_dictation", { wavBase64 });
}

export async function onWhisperModelProgress(
  handler: (message: string) => void,
): Promise<UnlistenFn> {
  return listen<string>("whisper-model-progress", (event) => {
    handler(event.payload);
  });
}
