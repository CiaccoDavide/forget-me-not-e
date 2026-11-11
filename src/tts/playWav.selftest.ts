/**
 * Run: npx vite-node src/tts/playWav.selftest.ts
 *
 * WAV helpers for Web Audio playback (#156 / #159).
 */
import { encodeDecodedWav } from "./wavConcat";
import { normalizeTtsPlaybackError, wavBlobUrl } from "./playWav";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const wav = encodeDecodedWav({
  sampleRate: 16_000,
  samples: new Float32Array(160).fill(0.1),
});

const { url, revoke } = wavBlobUrl(wav);
assert(url.startsWith("blob:"), `expected blob: URL, got ${url}`);
assert(typeof revoke === "function", "revoke helper");
revoke();
revoke(); // idempotent

const fromAb = wavBlobUrl(wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength));
assert(fromAb.url.startsWith("blob:"), "ArrayBuffer path");
fromAb.revoke();

assert(normalizeTtsPlaybackError(new Error("Load failed")) === "playback-failed", "load failed");
assert(normalizeTtsPlaybackError(new Error("wav-empty")) === "wav-empty", "passthrough");
assert(normalizeTtsPlaybackError(new Error("NotSupportedError")) === "decode-failed", "not supported");

console.log("playWav.selftest: ok");
