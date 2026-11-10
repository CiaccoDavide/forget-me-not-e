/**
 * Run: npx vite-node src/tts/wavConcat.selftest.ts
 * WAV concat for Read aloud audio export (#89).
 */
import {
  concatDecoded,
  decodeWavPcm,
  encodeDecodedWav,
  silence,
} from "./wavConcat";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const tone = new Float32Array(1600);
for (let i = 0; i < tone.length; i++) tone[i] = Math.sin((i / 1600) * Math.PI * 2) * 0.5;
const a = encodeDecodedWav({ sampleRate: 16_000, samples: tone });
const decoded = decodeWavPcm(a.buffer);
assert(decoded.sampleRate === 16_000, "sample rate round-trip");
assert(decoded.samples.length === 1600, "sample count round-trip");
assert(Math.abs(decoded.samples[400]!) > 0.1, "tone preserved");

const b = encodeDecodedWav({
  sampleRate: 16_000,
  samples: new Float32Array(800).fill(0.25),
});
const joined = concatDecoded(
  [decodeWavPcm(a.buffer), decodeWavPcm(b.buffer)],
  [100],
);
assert(joined.sampleRate === 16_000, "joined rate");
const expectedSilence = Math.round((16_000 * 100) / 1000);
assert(
  joined.samples.length === 1600 + expectedSilence + 800,
  `joined length ${joined.samples.length}`,
);
assert(silence(16_000, 0).length === 0, "zero silence");

console.log("ok   src/tts/wavConcat.selftest.ts");
