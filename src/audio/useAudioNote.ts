import { useCallback, useEffect, useRef, useState } from "react";
import { localVault } from "../vault/api";
import { onWhisperModelProgress, whisperStatus } from "./api";
import {
  startCaptureGraph,
  type CaptureGraph,
  type LevelSnapshot,
} from "./captureGraph";
import { micErrorMessage } from "./micAccess";
import { useLiveStt } from "./useLiveStt";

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
  const {
    liveTranscript,
    pending: livePending,
    error: liveSttError,
    attach: attachLive,
    detach: detachLive,
    finalize: finalizeLive,
    setEnabled: setLiveSttEnabled,
    reset: resetLive,
    getPartial,
  } = useLiveStt();

  const [phase, setPhase] = useState<AudioNotePhase>("idle");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [finalTranscript, setFinalTranscript] = useState<string | null>(null);
  const [result, setResult] = useState<AudioNoteResult | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [level, setLevel] = useState<LevelSnapshot>({
    peak: 0,
    rms: 0,
    peakDb: -80,
    rmsDb: -80,
  });
  const [liveEnabled, setLiveEnabledState] = useState(true);
  const [sampleRate, setSampleRate] = useState(0);

  const graphRef = useRef<CaptureGraph | null>(null);
  const tickTimer = useRef<number | null>(null);
  const startedAt = useRef(0);
  const progressUnlisten = useRef<(() => void) | null>(null);
  const liveEnabledRef = useRef(liveEnabled);
  liveEnabledRef.current = liveEnabled;

  const clearTick = useCallback(() => {
    if (tickTimer.current != null) {
      window.clearInterval(tickTimer.current);
      tickTimer.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    clearTick();
    graphRef.current?.cancel();
    graphRef.current = null;
    progressUnlisten.current?.();
    progressUnlisten.current = null;
    resetLive();
    setPhase("idle");
    setStatusMessage(null);
    setError(null);
    setFinalTranscript(null);
    setResult(null);
    setElapsedMs(0);
    setLevel({ peak: 0, rms: 0, peakDb: -80, rmsDb: -80 });
    setSampleRate(0);
  }, [clearTick, resetLive]);

  useEffect(() => () => reset(), [reset]);

  const setLiveEnabled = useCallback(
    (enabled: boolean) => {
      setLiveEnabledState(enabled);
      setLiveSttEnabled(enabled);
      if (graphRef.current) {
        setStatusMessage(
          enabled
            ? "LIVE · 3s windows · on-device"
            : "Recording (live transcript off)",
        );
      }
    },
    [setLiveSttEnabled],
  );

  const startRecording = useCallback(async () => {
    reset();
    setPhase("recording");
    setStatusMessage("Arming microphone…");
    try {
      const status = await whisperStatus();
      const wantLive = liveEnabledRef.current;
      if (!status.sidecarPresent && wantLive) {
        setStatusMessage("Listening (live STT unavailable — sidecar missing)");
      }
      const graph = await startCaptureGraph();
      graphRef.current = graph;
      setSampleRate(graph.sampleRate);
      startedAt.current = performance.now();

      tickTimer.current = window.setInterval(() => {
        const g = graphRef.current;
        if (!g) return;
        setLevel(g.getLevel());
        setElapsedMs(performance.now() - startedAt.current);
      }, 50);

      const canLive = wantLive && status.sidecarPresent;
      await attachLive(graph, { enabled: canLive });

      if (canLive) {
        progressUnlisten.current?.();
        progressUnlisten.current = await onWhisperModelProgress((msg) => {
          setStatusMessage(msg);
        });
        setStatusMessage("LIVE · 3s windows · on-device");
      } else if (!status.sidecarPresent) {
        setStatusMessage("Recording (live STT unavailable — sidecar missing)");
      } else {
        setStatusMessage("Recording (live transcript off)");
      }
    } catch (e) {
      setPhase("error");
      setError(micErrorMessage(e));
      setStatusMessage(null);
    }
  }, [attachLive, reset]);

  const stopRecording = useCallback(
    async (opts?: { transcribeFinal?: boolean }) => {
      const graph = graphRef.current;
      graphRef.current = null;
      clearTick();
      if (!graph) {
        setPhase("idle");
        return null;
      }

      const wantFinal = opts?.transcribeFinal !== false;
      const label = stampLabel();

      try {
        setPhase("saving");
        setStatusMessage("Saving audio…");
        await detachLive();
        const wav = await graph.stop();
        if (wav.size < 1000) {
          setPhase("error");
          setError("Recording too short.");
          setStatusMessage(null);
          return null;
        }

        const bytes = new Uint8Array(await wav.arrayBuffer());
        const mediaPath = await localVault.importMedia(bytes, `${label}.wav`);

        let transcript: string | null = getPartial();

        if (wantFinal) {
          setPhase("transcribing");
          setStatusMessage("Final on-device transcription…");
          const final = await finalizeLive(wav);
          if (final) {
            transcript = final;
            setFinalTranscript(final);
          } else if (!transcript) {
            setStatusMessage(
              liveSttError
                ? `Audio saved; transcript skipped (${liveSttError})`
                : "Audio saved; no speech detected",
            );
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
    [clearTick, detachLive, finalizeLive, getPartial, liveSttError],
  );

  const cancel = useCallback(() => {
    reset();
  }, [reset]);

  return {
    phase,
    statusMessage,
    error,
    liveTranscript,
    livePending,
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
