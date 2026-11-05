import { useCallback, useEffect, useRef, useState } from "react";
import { localVault } from "../vault/api";
import {
  ensureWhisperModel,
  onWhisperModelProgress,
  transcribeDictation,
  whisperStatus,
} from "./api";
import {
  startCaptureGraph,
  type CaptureGraph,
  type LevelSnapshot,
} from "./captureGraph";
import { blobToBase64 } from "./wav";

export type AudioNotePhase =
  | "idle"
  | "recording"
  | "saving"
  | "transcribing"
  | "ready"
  | "error";

export type AudioNoteResult = {
  mediaPath: string;
  transcript: string | null;
  label: string;
};

const CHUNK_MS = 10_000;

function stampLabel(d = new Date()): string {
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const da = String(d.getDate()).padStart(2, "0");
  const h = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `Audio ${y}-${mo}-${da} ${h}:${mi}`;
}

export function formatAudioEmbed(
  mediaPath: string,
  label: string,
  transcript: string | null,
): string {
  const link = `[${label}](${mediaPath})`;
  if (!transcript?.trim()) return `${link}\n`;
  return `${link}\n\n> ${transcript.trim().replace(/\n+/g, " ")}\n`;
}

export function useAudioNote() {
  const [phase, setPhase] = useState<AudioNotePhase>("idle");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [finalTranscript, setFinalTranscript] = useState<string | null>(null);
  const [result, setResult] = useState<AudioNoteResult | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [level, setLevel] = useState<LevelSnapshot>({
    peak: 0,
    rms: 0,
    peakDb: -80,
    rmsDb: -80,
  });
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [sampleRate, setSampleRate] = useState(0);

  const graphRef = useRef<CaptureGraph | null>(null);
  const liveRef = useRef(true);
  const chunkTimer = useRef<number | null>(null);
  const tickTimer = useRef<number | null>(null);
  const startedAt = useRef(0);
  const transcribingChunk = useRef(false);
  const liveParts = useRef<string[]>([]);
  const progressUnlisten = useRef<(() => void) | null>(null);

  liveRef.current = liveEnabled;

  const clearTimers = useCallback(() => {
    if (chunkTimer.current != null) {
      window.clearInterval(chunkTimer.current);
      chunkTimer.current = null;
    }
    if (tickTimer.current != null) {
      window.clearInterval(tickTimer.current);
      tickTimer.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    clearTimers();
    graphRef.current?.cancel();
    graphRef.current = null;
    progressUnlisten.current?.();
    progressUnlisten.current = null;
    liveParts.current = [];
    transcribingChunk.current = false;
    setPhase("idle");
    setStatusMessage(null);
    setError(null);
    setLiveTranscript("");
    setFinalTranscript(null);
    setResult(null);
    setElapsedMs(0);
    setLevel({ peak: 0, rms: 0, peakDb: -80, rmsDb: -80 });
    setSampleRate(0);
  }, [clearTimers]);

  useEffect(() => () => reset(), [reset]);

  const flushLiveChunk = useCallback(async () => {
    const graph = graphRef.current;
    if (!graph || !liveRef.current || transcribingChunk.current) return;
    const blob = graph.takeChunkWav(3);
    if (!blob) return;
    transcribingChunk.current = true;
    try {
      const b64 = await blobToBase64(blob);
      const text = await transcribeDictation(b64);
      if (text.trim()) {
        liveParts.current.push(text.trim());
        setLiveTranscript(liveParts.current.join(" "));
      }
    } catch {
      // Keep recording; partial failures are non-fatal.
    } finally {
      transcribingChunk.current = false;
    }
  }, []);

  const startRecording = useCallback(async () => {
    reset();
    setPhase("recording");
    setStatusMessage("Arming microphone…");
    try {
      const status = await whisperStatus();
      if (!status.sidecarPresent && liveRef.current) {
        // Still allow audio-only recording without sidecar.
        setStatusMessage("Listening (live STT unavailable — sidecar missing)");
      }
      const graph = await startCaptureGraph();
      graphRef.current = graph;
      setSampleRate(graph.sampleRate);
      startedAt.current = performance.now();
      setStatusMessage("Recording…");

      tickTimer.current = window.setInterval(() => {
        const g = graphRef.current;
        if (!g) return;
        setLevel(g.getLevel());
        setElapsedMs(performance.now() - startedAt.current);
      }, 50);

      chunkTimer.current = window.setInterval(() => {
        void flushLiveChunk();
      }, CHUNK_MS);

      if (liveRef.current && status.sidecarPresent) {
        progressUnlisten.current?.();
        progressUnlisten.current = await onWhisperModelProgress((msg) => {
          setStatusMessage(msg);
        });
        // Warm model in background so first chunk is faster.
        void ensureWhisperModel().catch(() => {
          /* ignore until stop */
        });
      }
    } catch (e) {
      const msg =
        e instanceof Error
          ? e.message
          : "Microphone unavailable — check OS privacy settings.";
      setPhase("error");
      setError(
        msg.includes("NotAllowed") || msg.includes("Permission")
          ? "Microphone permission denied."
          : msg,
      );
      setStatusMessage(null);
    }
  }, [flushLiveChunk, reset]);

  const stopRecording = useCallback(
    async (opts?: { transcribeFinal?: boolean }) => {
      const graph = graphRef.current;
      graphRef.current = null;
      clearTimers();
      if (!graph) {
        setPhase("idle");
        return null;
      }

      const wantFinal = opts?.transcribeFinal !== false;
      const label = stampLabel();

      try {
        setPhase("saving");
        setStatusMessage("Saving audio…");
        // One last live chunk before teardown
        if (liveRef.current) {
          await flushLiveChunk();
        }
        const wav = await graph.stop();
        if (wav.size < 1000) {
          setPhase("error");
          setError("Recording too short.");
          setStatusMessage(null);
          return null;
        }

        const bytes = new Uint8Array(await wav.arrayBuffer());
        const mediaPath = await localVault.importMedia(bytes, `${label}.wav`);

        let transcript: string | null = liveParts.current.join(" ").trim() || null;

        if (wantFinal) {
          setPhase("transcribing");
          setStatusMessage("Final on-device transcription…");
          try {
            await ensureWhisperModel();
            const b64 = await blobToBase64(wav);
            const final = await transcribeDictation(b64);
            if (final.trim()) {
              transcript = final.trim();
              setFinalTranscript(transcript);
              setLiveTranscript(transcript);
            }
          } catch (e) {
            // Keep audio + any live partials
            if (!transcript) {
              const msg = e instanceof Error ? e.message : String(e);
              setStatusMessage(`Audio saved; transcript skipped (${msg})`);
            }
          }
        }

        const packed: AudioNoteResult = {
          mediaPath,
          transcript,
          label,
        };
        setResult(packed);
        setPhase("ready");
        setStatusMessage("Ready to insert");
        progressUnlisten.current?.();
        progressUnlisten.current = null;
        return packed;
      } catch (e) {
        graph.cancel();
        const msg = e instanceof Error ? e.message : String(e);
        setPhase("error");
        setError(msg);
        setStatusMessage(null);
        return null;
      }
    },
    [clearTimers, flushLiveChunk],
  );

  const cancel = useCallback(() => {
    reset();
  }, [reset]);

  return {
    phase,
    statusMessage,
    error,
    liveTranscript,
    finalTranscript,
    result,
    elapsedMs,
    level,
    liveEnabled,
    setLiveEnabled,
    sampleRate,
    graphRef,
    isRecording: phase === "recording",
    isBusy:
      phase === "recording" ||
      phase === "saving" ||
      phase === "transcribing",
    startRecording,
    stopRecording,
    cancel,
    reset,
  };
}
