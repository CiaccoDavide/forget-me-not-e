import { convertFileSrc, invoke } from "@tauri-apps/api/core";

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

export function ttsVoiceDownload(id: string): Promise<TtsVoiceStatus> {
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

/** Play a local WAV path from the TTS cache via the asset protocol. */
export function ttsWavUrl(path: string): string {
  return convertFileSrc(path);
}

export function pickDefaultVoice(
  status: TtsStatus,
  lang?: string,
): TtsVoiceStatus | null {
  const installed = status.voices.filter((v) => v.installed);
  if (!installed.length) return null;
  const key = (lang ?? "en").toLowerCase().slice(0, 2);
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
