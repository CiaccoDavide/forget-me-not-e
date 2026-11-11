/**
 * Play TTS WAVs via Web Audio (#159 / #162).
 *
 * WKWebView rejects HTMLAudioElement with asset: src (#156), and blob: / asset
 * fetch can still fail with an opaque "Load failed". Bytes come from
 * `tts_read_wav` (Rust); playback uses decodeAudioData with a PCM fallback.
 */
import { ttsReadWavBase64 } from "./api";
import { decodeWavPcm } from "./wavConcat";

export type WavObjectUrl = {
  url: string;
  revoke: () => void;
};

export type WavPlayControls = {
  pause: () => void;
  resume: () => Promise<void>;
  stop: () => void;
};

/** Stable codes for UI localization (#159 / #162). */
export type TtsPlaybackErrorCode =
  | "wav-empty"
  | "read-failed"
  | "decode-failed"
  | "playback-failed"
  | "decode-unsupported"
  | "audio-locked";

const PLAYBACK_CODES: ReadonlySet<string> = new Set([
  "wav-empty",
  "read-failed",
  "decode-failed",
  "playback-failed",
  "decode-unsupported",
  "audio-locked",
]);

let ttsCtx: AudioContext | null = null;

function audioContextCtor(): typeof AudioContext | null {
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function ttsAudioContext(): AudioContext {
  const Ctor = audioContextCtor();
  if (!Ctor) {
    throw new Error("decode-unsupported");
  }
  if (!ttsCtx || ttsCtx.state === "closed") {
    ttsCtx = new Ctor();
  }
  return ttsCtx;
}

/**
 * Unlock Web Audio during a user gesture (#162).
 *
 * WKWebView / Safari keep AudioContext suspended until create+resume run in the
 * click/tap stack. Sample and Read aloud await synthesis first — if the context
 * is only created after that await, resume fails and we mislabel it as playback.
 * Call this synchronously at the start of the gesture handler (before awaits).
 */
export async function primeTtsAudioContext(): Promise<void> {
  const ctx = ttsAudioContext();
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch (e) {
      throw new Error("audio-locked", { cause: e });
    }
  }
  if (ctx.state === "suspended") {
    throw new Error("audio-locked");
  }
}

/** Build a blob: URL for a WAV byte buffer (kept for tests / non-playback uses). */
export function wavBlobUrl(bytes: ArrayBuffer | Uint8Array): WavObjectUrl {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  const blob = new Blob([copy], { type: "audio/wav" });
  const url = URL.createObjectURL(blob);
  let revoked = false;
  return {
    url,
    revoke: () => {
      if (revoked) return;
      revoked = true;
      URL.revokeObjectURL(url);
    },
  };
}

/** Decode a standard base64 string to an ArrayBuffer. */
export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64.trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** Load synthesized WAV bytes from the TTS cache via Rust (#162). */
export async function loadTtsWavBytes(path: string): Promise<ArrayBuffer> {
  let b64: string;
  try {
    b64 = await ttsReadWavBase64(path);
  } catch (e) {
    const msg = (typeof e === "string" ? e : e instanceof Error ? e.message : String(e ?? "")).trim();
    if (msg === "wav-empty" || /wav-empty/i.test(msg)) {
      throw new Error("wav-empty", { cause: e });
    }
    throw new Error("read-failed", { cause: e });
  }
  let buf: ArrayBuffer;
  try {
    buf = base64ToArrayBuffer(b64);
  } catch (e) {
    throw new Error("read-failed", { cause: e });
  }
  if (buf.byteLength < 44) throw new Error("wav-empty");
  return buf;
}

/** @deprecated Prefer loadTtsWavBytes + playWavBytes (#159). */
export async function loadTtsWavBlobUrl(path: string): Promise<WavObjectUrl> {
  return wavBlobUrl(await loadTtsWavBytes(path));
}

async function bufferFromWavBytes(
  ctx: AudioContext,
  bytes: ArrayBuffer,
): Promise<AudioBuffer> {
  // Prefer our PCM parser for sherpa WAVs; decodeAudioData as fallback.
  try {
    const pcm = decodeWavPcm(bytes);
    if (pcm.samples.length === 0) throw new Error("wav-empty");
    const audioBuffer = ctx.createBuffer(1, pcm.samples.length, pcm.sampleRate);
    audioBuffer.copyToChannel(new Float32Array(pcm.samples), 0);
    return audioBuffer;
  } catch (first) {
    const msg = first instanceof Error ? first.message : "";
    if (msg === "wav-empty") throw first;
    try {
      return await ctx.decodeAudioData(bytes.slice(0));
    } catch (e) {
      throw new Error("decode-failed", { cause: e });
    }
  }
}

/**
 * Play WAV bytes through Web Audio until ended.
 * Optional controls support pause/resume/stop for the Read aloud player.
 */
export async function playWavBytes(
  bytes: ArrayBuffer,
  onControls?: (controls: WavPlayControls) => void,
): Promise<void> {
  if (bytes.byteLength < 44) throw new Error("wav-empty");
  const ctx = ttsAudioContext();
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch (e) {
      throw new Error("audio-locked", { cause: e });
    }
  }
  if (ctx.state === "suspended") {
    throw new Error("audio-locked");
  }

  let audioBuffer: AudioBuffer;
  try {
    audioBuffer = await bufferFromWavBytes(ctx, bytes);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg === "wav-empty" || msg === "decode-unsupported") throw e;
    throw new Error("decode-failed", { cause: e });
  }

  const source = ctx.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(ctx.destination);

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      fn();
    };

    source.onended = () => finish(() => resolve());

    onControls?.({
      pause: () => {
        if (ctx.state === "running") void ctx.suspend();
      },
      resume: async () => {
        if (ctx.state === "suspended") await ctx.resume();
      },
      stop: () => {
        finish(() => {
          try {
            source.stop();
          } catch {
            /* already stopped */
          }
          resolve();
        });
      },
    });

    try {
      source.start(0);
    } catch (e) {
      finish(() => reject(new Error("playback-failed", { cause: e })));
    }
  });
}

/** True when `err` is already a stable playback stage code. */
export function isTtsPlaybackErrorCode(err: unknown): err is Error & {
  message: TtsPlaybackErrorCode;
} {
  return err instanceof Error && PLAYBACK_CODES.has(err.message);
}

/** Map WebKit / helper failures to stable codes (and keep known codes). */
export function normalizeTtsPlaybackError(err: unknown): TtsPlaybackErrorCode {
  const raw =
    err instanceof DOMException
      ? err.message
      : err instanceof Error
        ? err.message
        : String(err);
  const msg = raw.trim() || "playback-failed";
  if (PLAYBACK_CODES.has(msg)) {
    return msg as TtsPlaybackErrorCode;
  }
  if (/load failed/i.test(msg)) return "read-failed";
  if (/audio.?locked|NotAllowedError|gesture/i.test(msg)) return "audio-locked";
  if (/not\s*supported|NotSupported|decode/i.test(msg)) return "decode-failed";
  return "playback-failed";
}

/** @deprecated Prefer playWavBytes (#159). */
export function playHtmlAudio(
  audio: HTMLAudioElement,
  url: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const onEnded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("playback-failed"));
    };
    const cleanup = () => {
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
    };
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);
    audio.src = url;
    void audio.play().catch((e) => {
      cleanup();
      reject(new Error(normalizeTtsPlaybackError(e)));
    });
  });
}


/** i18n key for a player / sample error code. */
export function ttsPlaybackErrorKey(code: string | null | undefined): string {
  switch (code) {
    case "no-voice":
    case "sidecar-missing":
      return "readAloud.needVoice";
    case "empty":
      return "readAloud.empty";
    case "wav-empty":
      return "readAloud.errWavEmpty";
    case "read-failed":
      return "readAloud.errReadFailed";
    case "decode-failed":
    case "decode-unsupported":
      return "readAloud.errDecodeFailed";
    case "audio-locked":
      return "readAloud.errAudioLocked";
    case "playback-failed":
      return "readAloud.errPlaybackFailed";
    default:
      return "readAloud.errPlaybackFailed";
  }
}

/**
 * Sample / Settings path: keep synthesize errors as their own message; only
 * map known playback stage codes to i18n (#162).
 */
export function formatTtsSampleError(
  err: unknown,
  t: (key: string) => string,
): string {
  if (isTtsPlaybackErrorCode(err)) {
    return t(ttsPlaybackErrorKey(err.message));
  }
  const raw =
    err instanceof Error ? err.message.trim() : String(err ?? "").trim();
  if (!raw) return t(ttsPlaybackErrorKey("playback-failed"));
  if (PLAYBACK_CODES.has(raw)) {
    return t(ttsPlaybackErrorKey(raw));
  }
  if (/sidecar|sherpa-onnx|Voice not installed|Unknown voice/i.test(raw)) {
    return t("readAloud.needVoice");
  }
  // Opaque WKWebView fetch failures used to look like playback; treat as read.
  if (/load failed/i.test(raw)) return t(ttsPlaybackErrorKey("read-failed"));
  if (/NotAllowed|audio.?locked|gesture/i.test(raw)) {
    return t(ttsPlaybackErrorKey("audio-locked"));
  }
  if (/not\s*supported|NotSupported|decode/i.test(raw)) {
    return t(ttsPlaybackErrorKey("decode-failed"));
  }
  // Synth / invoke / other — show the real message, not "Could not play…".
  return raw;
}
