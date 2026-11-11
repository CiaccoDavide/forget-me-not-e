import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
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

export type TimedTranscriptSegment = {
  startMs: number;
  endMs: number;
  text: string;
};

export type TimedTranscript = {
  segments: TimedTranscriptSegment[];
  text: string;
  cancelled: boolean;
};

/** Chunked / timed Whisper for meeting capture (#118). */
export function transcribeMediaTimed(relative: string): Promise<TimedTranscript> {
  return invoke<TimedTranscript>("transcribe_media_timed", { relative });
}

export function cancelWhisperTranscribe(): Promise<boolean> {
  return invoke<boolean>("cancel_whisper_transcribe");
}

export async function onWhisperTranscribeProgress(
  handler: (message: string) => void,
): Promise<UnlistenFn> {
  return listen<string>("whisper-transcribe-progress", (event) => {
    handler(event.payload);
  });
}

export const WHISPER_AUDIO_EXT_RE = /\.(wav|mp3|ogg|flac)$/i;

export function isTranscribableAudioPath(path: string): boolean {
  return WHISPER_AUDIO_EXT_RE.test(path);
}
