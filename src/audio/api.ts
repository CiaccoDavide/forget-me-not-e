import { invoke } from "@tauri-apps/api/core";
import {
  ensureWhisperModel,
  onWhisperModelProgress,
  transcribeDictation,
  whisperStatus,
  type WhisperStatus,
} from "../dictation/api";

export {
  ensureWhisperModel,
  onWhisperModelProgress,
  transcribeDictation,
  whisperStatus,
  type WhisperStatus,
};

export function transcribeMediaPath(relative: string): Promise<string> {
  return invoke<string>("transcribe_media_path", { relative });
}

export const WHISPER_AUDIO_EXT_RE = /\.(wav|mp3|ogg|flac)$/i;

export function isTranscribableAudioPath(path: string): boolean {
  return WHISPER_AUDIO_EXT_RE.test(path);
}
