import { useCallback, useEffect, useRef, useState } from "react";
import { ensureWhisperModel, transcribeDictation } from "./api";
import type { CaptureGraph } from "./captureGraph";
import { blobToBase64 } from "./wav";

export const LIVE_STT_CHUNK_MS = 3_000;
export const LIVE_STT_MIN_SECONDS = 1.5;
export const LIVE_STT_OVERLAP_SECONDS = 0.5;

/** If the new chunk begins with the tail of the previous text, drop that prefix. */
export function trimTranscriptOverlap(prev: string, next: string): string {
  const a = prev.trim();
  const b = next.trim();
  if (!b) return "";
  if (!a) return b;

  const aLower = a.toLowerCase();
  const bLower = b.toLowerCase();
  const max = Math.min(a.length, b.length, 80);
  for (let n = max; n >= 8; n--) {
    const tail = aLower.slice(-n);
    if (bLower.startsWith(tail)) {
      return b.slice(n).trim();
    }
  }
  // Word-boundary soft overlap: last few words of a appear at start of b
  const aWords = a.split(/\s+/);
  const bWords = b.split(/\s+/);
  for (let w = Math.min(6, aWords.length, bWords.length); w >= 2; w--) {
    const tail = aWords.slice(-w).join(" ").toLowerCase();
    const head = bWords.slice(0, w).join(" ").toLowerCase();
    if (tail === head) {
      return bWords.slice(w).join(" ").trim();
    }
  }
  return b;
}

function appendPart(prev: string, next: string): string {
  const trimmed = trimTranscriptOverlap(prev, next);
  if (!trimmed) return prev;
  return prev ? `${prev} ${trimmed}` : trimmed;
}

export function useLiveStt() {
  const [liveTranscript, setLiveTranscript] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const graphRef = useRef<CaptureGraph | null>(null);
  const enabledRef = useRef(true);
  const timerRef = useRef<number | null>(null);
  const busyRef = useRef(false);
  const partsRef = useRef("");
  const attachedRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current != null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    clearTimer();
    graphRef.current = null;
    enabledRef.current = true;
    busyRef.current = false;
    partsRef.current = "";
    attachedRef.current = false;
    setLiveTranscript("");
    setPending(false);
    setError(null);
  }, [clearTimer]);

  useEffect(() => () => reset(), [reset]);

  const flushChunk = useCallback(async (forceMinSeconds = LIVE_STT_MIN_SECONDS) => {
    const graph = graphRef.current;
    if (!graph || !enabledRef.current || busyRef.current) return;
    const blob = graph.takeChunkWav(
      forceMinSeconds,
      LIVE_STT_OVERLAP_SECONDS,
    );
    if (!blob) return;

    busyRef.current = true;
    setPending(true);
    try {
      const b64 = await blobToBase64(blob);
      const text = await transcribeDictation(b64);
      if (text.trim()) {
        partsRef.current = appendPart(partsRef.current, text.trim());
        setLiveTranscript(partsRef.current);
      }
    } catch (e) {
      // Non-fatal during live streaming
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
    } finally {
      busyRef.current = false;
      setPending(false);
    }
  }, []);

  const attach = useCallback(
    async (graph: CaptureGraph, opts?: { enabled?: boolean }) => {
      clearTimer();
      graphRef.current = graph;
      enabledRef.current = opts?.enabled !== false;
      partsRef.current = "";
      setLiveTranscript("");
      setError(null);
      setPending(false);
      attachedRef.current = true;

      if (!enabledRef.current) return;

      // Warm model in background
      void ensureWhisperModel().catch(() => {
        /* finalize will surface errors */
      });

      timerRef.current = window.setInterval(() => {
        void flushChunk();
      }, LIVE_STT_CHUNK_MS);
    },
    [clearTimer, flushChunk],
  );

  const setEnabled = useCallback(
    (enabled: boolean) => {
      enabledRef.current = enabled;
      if (!attachedRef.current || !graphRef.current) return;
      if (enabled && timerRef.current == null) {
        void ensureWhisperModel().catch(() => undefined);
        timerRef.current = window.setInterval(() => {
          void flushChunk();
        }, LIVE_STT_CHUNK_MS);
      } else if (!enabled) {
        clearTimer();
      }
    },
    [clearTimer, flushChunk],
  );

  const detach = useCallback(async () => {
    clearTimer();
    if (enabledRef.current) {
      // Drain a short leftover before the graph is stopped by the caller.
      await flushChunk(0.8);
    }
    // Wait briefly if a chunk is mid-flight
    const start = performance.now();
    while (busyRef.current && performance.now() - start < 15_000) {
      await new Promise((r) => setTimeout(r, 50));
    }
    graphRef.current = null;
    attachedRef.current = false;
    setPending(false);
  }, [clearTimer, flushChunk]);

  const finalize = useCallback(async (fullWav: Blob): Promise<string | null> => {
    if (fullWav.size < 1000) return partsRef.current.trim() || null;
    setPending(true);
    try {
      await ensureWhisperModel();
      const b64 = await blobToBase64(fullWav);
      const text = (await transcribeDictation(b64)).trim();
      if (text) {
        partsRef.current = text;
        setLiveTranscript(text);
        setError(null);
        return text;
      }
      return partsRef.current.trim() || null;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      return partsRef.current.trim() || null;
    } finally {
      setPending(false);
    }
  }, []);

  const getPartial = useCallback(
    () => partsRef.current.trim() || null,
    [],
  );

  return {
    liveTranscript,
    pending,
    error,
    attach,
    detach,
    finalize,
    setEnabled,
    reset,
    getPartial,
  };
}
