import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type TtsSpeaker = { id: number; label: string };

export type TtsVoice = {
  id: string;
  family: string;
  languages: string[];
  speakers: TtsSpeaker[];
  archiveUrl: string;
  sizeBytes: number;
  sha256: string;
  license: string;
  label: string;
  sampleRate: number;
  defaultFor: string[];
  modelFile: string;
  voicesFile?: string | null;
  tokensFile: string;
  lexiconFiles?: string[];
  needsSharedLexicon?: boolean;
};

export type TtsVoiceStatus = TtsVoice & {
  installed: boolean;
  path: string | null;
};

export type TtsStatus = {
  sidecarPresent: boolean;
  sidecarPath: string | null;
  voices: TtsVoiceStatus[];
  defaultVoiceByLang: Record<string, string>;
  voicesDir: string;
};

export type TtsSynthesizeResult = {
  path: string;
  sampleRate: number;
  cached: boolean;
  requestId: string;
};

export function ttsStatus(): Promise<TtsStatus> {
  return invoke<TtsStatus>("tts_status");
}

export async function ttsVoiceDownload(id: string): Promise<TtsVoiceStatus> {
  // Phones on mobile data ask before the download (#186).
  const voice = (await ttsStatus().catch(() => null))?.voices.find((v) => v.id === id);
  if (!voice?.installed) {
    const [{ guardModelDownload }, { t }] = await Promise.all([
      import("../app/downloadGuard"),
      import("../i18n"),
    ]);
    await guardModelDownload(t("downloads.voice", { name: voice?.label ?? id }), voice?.sizeBytes);
  }
  return invoke<TtsVoiceStatus>("tts_voice_download", { id });
}

export function ttsVoiceDelete(id: string): Promise<void> {
  return invoke("tts_voice_delete", { id });
}

export function ttsSynthesize(opts: {
  text: string;
  voiceId: string;
  speaker?: number;
  speed?: number;
  requestId?: string;
}): Promise<TtsSynthesizeResult> {
  return invoke<TtsSynthesizeResult>("tts_synthesize", {
    request: {
      text: opts.text,
      voiceId: opts.voiceId,
      speaker: opts.speaker ?? null,
      speed: opts.speed ?? null,
      requestId: opts.requestId ?? null,
    },
  });
}

export function ttsCancel(requestId: string): Promise<boolean> {
  return invoke<boolean>("tts_cancel", { requestId });
}

/** asset: URL for a TTS cache path (export / legacy). Prefer `tts_read_wav` for playback (#162). */
export function ttsWavUrl(path: string): string {
  return convertFileSrc(path);
}

/** Read synthesized WAV bytes from the TTS cache (Rust; avoids WKWebView asset fetch). */
export async function ttsReadWavBase64(path: string): Promise<string> {
  return invoke<string>("tts_read_wav", { path });
}

export function pickDefaultVoice(
  status: TtsStatus,
  lang?: string,
  preferredByLang?: Record<string, string> | null,
): TtsVoiceStatus | null {
  const installed = status.voices.filter((v) => v.installed);
  if (!installed.length) return null;
  const key = (lang ?? "en").toLowerCase().slice(0, 2);
  const userPreferred = preferredByLang?.[key];
  if (userPreferred) {
    const hit = installed.find((v) => v.id === userPreferred);
    if (hit) return hit;
  }
  const preferredId = status.defaultVoiceByLang[key];
  if (preferredId) {
    const hit = installed.find((v) => v.id === preferredId);
    if (hit) return hit;
  }
  const byLang = installed.find((v) =>
    v.languages.some((l) => l.toLowerCase().startsWith(key)),
  );
  return byLang ?? installed[0] ?? null;
}

/** Progress lines from `tts_voice_download` (`id done / total`). */
export async function onTtsVoiceProgress(
  handler: (message: string) => void,
): Promise<() => void> {
  const un = await listen<string>("tts-voice-progress", (ev) => {
    handler(ev.payload);
  });
  return () => {
    void un();
  };
}

export function formatVoiceBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(0)} MB`;
}
