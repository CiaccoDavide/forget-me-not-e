/**
 * Run: npx vite-node src/tts/playWav.selftest.ts
 *
 * WAV helpers for Web Audio playback (#156 / #159).
 */
import { encodeDecodedWav } from "./wavConcat";
import {
  base64ToArrayBuffer,
  formatTtsSampleError,
  isTtsPlaybackErrorCode,
  normalizeTtsPlaybackError,
  ttsPlaybackErrorKey,
  wavBlobUrl,
} from "./playWav";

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

const b64 = Buffer.from(wav).toString("base64");
const round = new Uint8Array(base64ToArrayBuffer(b64));
assert(round.byteLength === wav.byteLength, "base64 round-trip length");
assert(round[0] === wav[0] && round[1] === wav[1], "base64 round-trip bytes");

assert(normalizeTtsPlaybackError(new Error("Load failed")) === "read-failed", "load failed → read");
assert(normalizeTtsPlaybackError(new Error("wav-empty")) === "wav-empty", "passthrough");
assert(normalizeTtsPlaybackError(new Error("NotSupportedError")) === "decode-failed", "not supported");
assert(normalizeTtsPlaybackError(new Error("audio-locked")) === "audio-locked", "audio-locked");
assert(normalizeTtsPlaybackError(new Error("NotAllowedError")) === "audio-locked", "NotAllowed");
assert(isTtsPlaybackErrorCode(new Error("decode-failed")), "is playback code");
assert(!isTtsPlaybackErrorCode(new Error("TTS timed out")), "synth is not playback code");
assert(ttsPlaybackErrorKey("audio-locked") === "readAloud.errAudioLocked", "locked key");
assert(
  formatTtsSampleError(new Error("TTS timed out"), (k) => k) === "TTS timed out",
  "synth message kept",
);
assert(
  formatTtsSampleError(new Error("playback-failed"), (k) => k) === "readAloud.errPlaybackFailed",
  "playback mapped",
);
assert(
  formatTtsSampleError(new Error("Load failed"), (k) => k) === "readAloud.errReadFailed",
  "Load failed → read",
);
assert(
  formatTtsSampleError(new Error("sherpa-onnx-offline-tts sidecar missing"), (k) => k) ===
    "readAloud.needVoice",
  "sidecar → needVoice",
);

console.log("playWav.selftest: ok");
