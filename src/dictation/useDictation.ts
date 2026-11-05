import { useCallback, useEffect, useRef, useState } from "react";
import {
  onWhisperModelProgress,
  whisperStatus,
  type WhisperStatus,
} from "../audio/api";
import {
  startCaptureGraph,
  type CaptureGraph,
} from "../audio/captureGraph";
import { micErrorMessage } from "../audio/micAccess";
import { useLiveStt } from "../audio/useLiveStt";

export type DictationPhase =
  | "idle"
  | "recording"
  | "downloading"
  | "transcribing"
  | "error";

export function useDictation() {
  const {
    liveTranscript,
    pending: livePending,
    attach: attachLive,
    detach: detachLive,
    finalize: finalizeLive,
    reset: resetLive,
    getPartial,
  } = useLiveStt();

  const [phase, setPhase] = useState<DictationPhase>("idle");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [whisper, setWhisper] = useState<WhisperStatus | null>(null);

  const graphRef = useRef<CaptureGraph | null>(null);
  const progressUnlisten = useRef<(() => void) | null>(null);

  const cleanupProgress = useCallback(() => {
    progressUnlisten.current?.();
    progressUnlisten.current = null;
  }, []);

  const cancel = useCallback(() => {
    graphRef.current?.cancel();
    graphRef.current = null;
    cleanupProgress();
    resetLive();
    setPhase("idle");
    setStatusMessage(null);
    setError(null);
  }, [cleanupProgress, resetLive]);

  useEffect(() => () => cancel(), [cancel]);

  const refreshStatus = useCallback(async () => {
    try {
      const status = await whisperStatus();
      setWhisper(status);
      return status;
    } catch {
      return null;
    }
  }, []);

  const startRecording = useCallback(async () => {
    setPhase("recording");
    setStatusMessage("Arming microphone…");
    setError(null);
    resetLive();
    try {
      const status = await whisperStatus();
      setWhisper(status);
      if (!status.sidecarPresent) {
        setPhase("error");
        setStatusMessage(null);
        setError(
          "whisper-cli sidecar missing — use System dictation, or run scripts/fetch-whisper-sidecar.sh",
        );
        return;
      }

      const graph = await startCaptureGraph();
      graphRef.current = graph;
      await attachLive(graph, { enabled: true });

      cleanupProgress();
      progressUnlisten.current = await onWhisperModelProgress((message) => {
        setStatusMessage(message);
      });

      setPhase("recording");
      setStatusMessage("LIVE · 3s windows · on-device — Stop when done.");
    } catch (e) {
      graphRef.current?.cancel();
      graphRef.current = null;
      setPhase("error");
      setStatusMessage(null);
      setError(micErrorMessage(e));
    }
  }, [attachLive, cleanupProgress, resetLive]);

  const stopAndTranscribe = useCallback(async (): Promise<string | null> => {
    const graph = graphRef.current;
    graphRef.current = null;
    if (!graph) {
      setPhase("idle");
      setStatusMessage(null);
      return null;
    }

    try {
      setPhase("downloading");
      setStatusMessage("Finishing live windows…");
      await detachLive();

      const wav = await graph.stop();
      if (wav.size < 1000) {
        setPhase("error");
        setStatusMessage(null);
        setError("Recording too short.");
        return null;
      }

      setPhase("transcribing");
      setStatusMessage("Final on-device transcription…");
      const text = await finalizeLive(wav);
      const fallback = getPartial();
      const out = (text || fallback || "").trim();

      cleanupProgress();
      if (!out) {
        setPhase("error");
        setStatusMessage(null);
        setError("No speech detected");
        return null;
      }

      setPhase("idle");
      setStatusMessage(null);
      setError(null);
      setWhisper((w) =>
        w ? { ...w, ready: true, modelPresent: true } : w,
      );
      return out;
    } catch (e) {
      cleanupProgress();
      const msg = e instanceof Error ? e.message : String(e);
      setPhase("error");
      setStatusMessage(null);
      setError(msg);
      return null;
    }
  }, [cleanupProgress, detachLive, finalizeLive, getPartial]);

  return {
    phase,
    statusMessage,
    error,
    whisper,
    liveTranscript,
    livePending,
    isBusy:
      phase === "recording" ||
      phase === "downloading" ||
      phase === "transcribing",
    isRecording: phase === "recording",
    startRecording,
    stopAndTranscribe,
    cancel,
    refreshStatus,
  };
}
