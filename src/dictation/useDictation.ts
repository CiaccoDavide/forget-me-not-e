import { useCallback, useEffect, useRef, useState } from "react";
import {
  ensureWhisperModel,
  onWhisperModelProgress,
  transcribeDictation,
  whisperStatus,
  type WhisperStatus,
} from "./api";
import {
  blobToBase64,
  startDictationRecorder,
  type DictationRecorder,
} from "./recorder";

export type DictationPhase =
  | "idle"
  | "recording"
  | "downloading"
  | "transcribing"
  | "error";

export type DictationState = {
  phase: DictationPhase;
  statusMessage: string | null;
  error: string | null;
  whisper: WhisperStatus | null;
};

const IDLE: DictationState = {
  phase: "idle",
  statusMessage: null,
  error: null,
  whisper: null,
};

export function useDictation() {
  const [state, setState] = useState<DictationState>(IDLE);
  const recorderRef = useRef<DictationRecorder | null>(null);
  const progressUnlisten = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
      recorderRef.current = null;
      progressUnlisten.current?.();
      progressUnlisten.current = null;
    };
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const whisper = await whisperStatus();
      setState((s) => ({ ...s, whisper }));
      return whisper;
    } catch {
      return null;
    }
  }, []);

  const cancel = useCallback(() => {
    recorderRef.current?.cancel();
    recorderRef.current = null;
    progressUnlisten.current?.();
    progressUnlisten.current = null;
    setState((s) => ({
      ...IDLE,
      whisper: s.whisper,
    }));
  }, []);

  const startRecording = useCallback(async () => {
    setState((s) => ({
      ...s,
      phase: "recording",
      statusMessage: "Listening… click Stop when done.",
      error: null,
    }));
    try {
      const status = await whisperStatus();
      if (!status.sidecarPresent) {
        setState((s) => ({
          ...s,
          phase: "error",
          statusMessage: null,
          error:
            "whisper-cli sidecar missing — use System dictation, or run scripts/fetch-whisper-sidecar.sh",
          whisper: status,
        }));
        return;
      }
      const recorder = await startDictationRecorder();
      recorderRef.current = recorder;
      setState((s) => ({
        ...s,
        phase: "recording",
        statusMessage: "Listening… click Stop when done.",
        error: null,
        whisper: status,
      }));
    } catch (e) {
      const msg =
        e instanceof Error
          ? e.message
          : "Microphone unavailable — check OS privacy settings.";
      setState((s) => ({
        ...s,
        phase: "error",
        statusMessage: null,
        error: msg.includes("Permission") || msg.includes("NotAllowed")
          ? "Microphone permission denied."
          : msg,
      }));
    }
  }, []);

  const stopAndTranscribe = useCallback(async (): Promise<string | null> => {
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (!recorder) {
      setState((s) => ({ ...s, phase: "idle", statusMessage: null }));
      return null;
    }

    try {
      const wav = await recorder.stop();
      if (wav.size < 1000) {
        setState((s) => ({
          ...s,
          phase: "error",
          statusMessage: null,
          error: "Recording too short.",
        }));
        return null;
      }

      progressUnlisten.current?.();
      progressUnlisten.current = await onWhisperModelProgress((message) => {
        setState((s) => ({
          ...s,
          phase: "downloading",
          statusMessage: message,
        }));
      });

      setState((s) => ({
        ...s,
        phase: "downloading",
        statusMessage: "Preparing on-device model…",
        error: null,
      }));
      await ensureWhisperModel();

      setState((s) => ({
        ...s,
        phase: "transcribing",
        statusMessage: "Transcribing on-device…",
      }));
      const b64 = await blobToBase64(wav);
      const text = await transcribeDictation(b64);

      progressUnlisten.current?.();
      progressUnlisten.current = null;
      setState((s) => ({
        ...IDLE,
        whisper: s.whisper ? { ...s.whisper, ready: true, modelPresent: true } : s.whisper,
      }));
      return text;
    } catch (e) {
      progressUnlisten.current?.();
      progressUnlisten.current = null;
      const msg = e instanceof Error ? e.message : String(e);
      setState((s) => ({
        ...s,
        phase: "error",
        statusMessage: null,
        error: msg,
      }));
      return null;
    }
  }, []);

  return {
    ...state,
    isBusy:
      state.phase === "recording" ||
      state.phase === "downloading" ||
      state.phase === "transcribing",
    isRecording: state.phase === "recording",
    startRecording,
    stopAndTranscribe,
    cancel,
    refreshStatus,
  };
}
