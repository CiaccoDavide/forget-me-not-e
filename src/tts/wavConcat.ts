/**
 * Concatenate mono PCM WAV buffers (same sample rate) with optional silence gaps (#89).
 */
import { writeString } from "../audio/wav";

export type DecodedWav = {
  sampleRate: number;
  /** Float samples in [-1, 1]. */
  samples: Float32Array;
};

/** Parse a standard PCM WAV (16-bit mono or stereo → mono). */
export function decodeWavPcm(buf: ArrayBuffer): DecodedWav {
  const view = new DataView(buf);
  if (view.byteLength < 44) throw new Error("WAV too short");
  const riff = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3),
  );
  if (riff !== "RIFF") throw new Error("Not a RIFF WAV");
  let offset = 12;
  let sampleRate = 0;
  let numChannels = 1;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;
  while (offset + 8 <= view.byteLength) {
    const id = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3),
    );
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === "fmt ") {
      const format = view.getUint16(body, true);
      if (format !== 1) throw new Error("Only PCM WAV supported");
      numChannels = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bitsPerSample = view.getUint16(body + 14, true);
      if (bitsPerSample !== 16) throw new Error("Only 16-bit PCM WAV supported");
    } else if (id === "data") {
      dataOffset = body;
      dataSize = size;
      break;
    }
    offset = body + size + (size % 2);
  }
  if (dataOffset < 0 || sampleRate <= 0) throw new Error("Invalid WAV");
  const frameCount = Math.floor(dataSize / ((numChannels * bitsPerSample) / 8));
  const samples = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    for (let c = 0; c < numChannels; c++) {
      const s = view.getInt16(dataOffset + (i * numChannels + c) * 2, true);
      sum += s < 0 ? s / 0x8000 : s / 0x7fff;
    }
    samples[i] = sum / numChannels;
  }
  return { sampleRate, samples };
}

export function silence(sampleRate: number, ms: number): Float32Array {
  const n = Math.max(0, Math.round((sampleRate * ms) / 1000));
  return new Float32Array(n);
}

/** Join decoded clips; inserts silence of `pauseAfterMs[i]` after clip i (except last). */
export function concatDecoded(
  clips: DecodedWav[],
  pauseAfterMs: number[],
): DecodedWav {
  if (!clips.length) throw new Error("No audio clips");
  const rate = clips[0]!.sampleRate;
  for (const c of clips) {
    if (c.sampleRate !== rate) {
      throw new Error(`Sample rate mismatch: ${c.sampleRate} vs ${rate}`);
    }
  }
  const parts: Float32Array[] = [];
  for (let i = 0; i < clips.length; i++) {
    parts.push(clips[i]!.samples);
    if (i < clips.length - 1) {
      const ms = pauseAfterMs[i] ?? 0;
      if (ms > 0) parts.push(silence(rate, ms));
    }
  }
  const total = parts.reduce((n, p) => n + p.length, 0);
  const samples = new Float32Array(total);
  let off = 0;
  for (const p of parts) {
    samples.set(p, off);
    off += p.length;
  }
  return { sampleRate: rate, samples };
}

export function encodeDecodedWav(decoded: DecodedWav): Uint8Array {
  const samples = decoded.samples;
  const sampleRate = decoded.sampleRate;
  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(view, 36, "data");
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}
