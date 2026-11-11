/**
 * Play TTS WAVs via Web Audio (#159).
 *
 * WKWebView rejects HTMLAudioElement with asset: src (#156), and blob: src
 * can still fail with an opaque "Load failed". decodeAudioData / PCM decode
 * into an AudioBufferSourceNode avoids the HTML media element entirely.
 */
import { decodeWavPcm } from "./wavConcat";
import { ttsWavUrl } from "./api";

export type WavObjectUrl = {
  url: string;
  revoke: () => void;
};

export type WavPlayControls = {
  pause: () => void;
  resume: () => Promise<void>;
  stop: () => void;
};

/** Stable codes for UI localization (#159). */
export type TtsPlaybackErrorCode =
  | "wav-empty"
  | "read-failed"
  | "decode-failed"
  | "playback-failed"
  | "decode-unsupported";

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

/** Load synthesized WAV bytes from disk through the asset protocol. */
export async function loadTtsWavBytes(path: string): Promise<ArrayBuffer> {
  const res = await fetch(ttsWavUrl(path));
  if (!res.ok) {
    throw new Error("read-failed");
  }
  const buf = await res.arrayBuffer();
  if (buf.byteLength < 44) {
    throw new Error("wav-empty");
  }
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
  try {
    return await ctx.decodeAudioData(bytes.slice(0));
  } catch {
    const pcm = decodeWavPcm(bytes);
    if (pcm.samples.length === 0) throw new Error("wav-empty");
    const audioBuffer = ctx.createBuffer(1, pcm.samples.length, pcm.sampleRate);
    audioBuffer.copyToChannel(new Float32Array(pcm.samples), 0);
    return audioBuffer;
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
      throw new Error("playback-failed", { cause: e });
    }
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
    } catch {
      finish(() => reject(new Error("playback-failed")));
    }
  });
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
  if (
    msg === "wav-empty" ||
    msg === "read-failed" ||
    msg === "decode-failed" ||
    msg === "playback-failed" ||
    msg === "decode-unsupported"
  ) {
    return msg;
  }
  if (/load failed/i.test(msg)) return "playback-failed";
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
    case "playback-failed":
    default:
      return "readAloud.errPlaybackFailed";
  }
}
