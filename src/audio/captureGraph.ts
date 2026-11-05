import { getMicrophoneStream } from "./micAccess";
import { mergeFloat32, pcmToWavBlob, TARGET_RATE } from "./wav";

export type LevelSnapshot = {
  /** Peak amplitude 0..1 */
  peak: number;
  /** RMS 0..1 */
  rms: number;
  /** Peak in dBFS (clamped) */
  peakDb: number;
  /** RMS in dBFS */
  rmsDb: number;
};

export type CaptureGraph = {
  sampleRate: number;
  /** Target encode rate for saved WAV / STT chunks. */
  targetRate: number;
  getLevel: () => LevelSnapshot;
  /** Copy time-domain analyser samples into `out` (−1..1). */
  getWaveform: (out: Float32Array) => void;
  /** Copy frequency bins (0..255) into `out`. */
  getFrequencyBins: (out: Uint8Array) => void;
  frequencyBinCount: number;
  fftSize: number;
  /**
   * Take PCM accumulated since the last take (or start) and encode as 16 kHz WAV.
   * Keeps `overlapSeconds` of audio for the next window. Does not stop capture.
   * Returns null if too little audio.
   */
  takeChunkWav: (minSeconds?: number, overlapSeconds?: number) => Blob | null;
  /** Full recording as 16 kHz mono WAV. Stops the graph. */
  stop: () => Promise<Blob>;
  cancel: () => void;
};

function toDb(amp: number): number {
  if (amp <= 1e-8) return -80;
  return Math.max(-80, 20 * Math.log10(amp));
}

export async function startCaptureGraph(): Promise<CaptureGraph> {
  const stream = await getMicrophoneStream();

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.65;

  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const mute = ctx.createGain();
  mute.gain.value = 0;

  const allChunks: Float32Array[] = [];
  let sinceChunk: Float32Array[] = [];
  let cancelled = false;

  const timeBuf = new Float32Array(analyser.fftSize);

  processor.onaudioprocess = (event) => {
    if (cancelled) return;
    const input = event.inputBuffer.getChannelData(0);
    const copy = new Float32Array(input);
    allChunks.push(copy);
    sinceChunk.push(copy);
  };

  source.connect(analyser);
  analyser.connect(processor);
  processor.connect(mute);
  mute.connect(ctx.destination);

  const cleanup = () => {
    try {
      processor.disconnect();
      analyser.disconnect();
      source.disconnect();
      mute.disconnect();
    } catch {
      /* ignore */
    }
    for (const track of stream.getTracks()) {
      track.stop();
    }
    void ctx.close();
  };

  return {
    sampleRate: ctx.sampleRate,
    targetRate: TARGET_RATE,
    frequencyBinCount: analyser.frequencyBinCount,
    fftSize: analyser.fftSize,

    getLevel() {
      analyser.getFloatTimeDomainData(timeBuf);
      let peak = 0;
      let sumSq = 0;
      for (let i = 0; i < timeBuf.length; i++) {
        const v = Math.abs(timeBuf[i]!);
        if (v > peak) peak = v;
        sumSq += timeBuf[i]! * timeBuf[i]!;
      }
      const rms = Math.sqrt(sumSq / timeBuf.length);
      return {
        peak,
        rms,
        peakDb: toDb(peak),
        rmsDb: toDb(rms),
      };
    },

    getWaveform(out) {
      const tmp = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(tmp);
      const step = tmp.length / out.length;
      for (let i = 0; i < out.length; i++) {
        out[i] = tmp[Math.floor(i * step)] ?? 0;
      }
    },

    getFrequencyBins(out) {
      const tmp = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(tmp);
      const n = Math.min(out.length, tmp.length);
      out.set(tmp.subarray(0, n));
    },

    takeChunkWav(minSeconds = 2, overlapSeconds = 0.5) {
      const pcm = mergeFloat32(sinceChunk);
      const secs = pcm.length / ctx.sampleRate;
      if (secs < minSeconds) {
        if (pcm.length > 0) sinceChunk = [pcm];
        else sinceChunk = [];
        return null;
      }
      const overlapSamples = Math.max(
        0,
        Math.floor(overlapSeconds * ctx.sampleRate),
      );
      if (overlapSamples > 0 && pcm.length > overlapSamples) {
        sinceChunk = [pcm.slice(pcm.length - overlapSamples)];
      } else {
        sinceChunk = [];
      }
      return pcmToWavBlob(pcm, ctx.sampleRate);
    },

    cancel() {
      cancelled = true;
      cleanup();
    },

    async stop() {
      cancelled = true;
      const fromRate = ctx.sampleRate;
      cleanup();
      const merged = mergeFloat32(allChunks);
      return pcmToWavBlob(merged, fromRate);
    },
  };
}
