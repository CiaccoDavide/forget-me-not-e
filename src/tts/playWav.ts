/**
 * Play TTS WAVs via blob: URLs (#156).
 *
 * WKWebView rejects HTMLAudioElement with an asset-protocol `src`
 * (`NotSupportedError`: "This operation is not supported"). Fetching the
 * same path still works (export uses it), so we materialize a blob: URL.
 */
import { ttsWavUrl } from "./api";

export type WavObjectUrl = {
  url: string;
  revoke: () => void;
};

/** Build a blob: URL for a WAV byte buffer (testable without Tauri). */
export function wavBlobUrl(bytes: ArrayBuffer | Uint8Array): WavObjectUrl {
  const view =
    bytes instanceof Uint8Array
      ? bytes
      : new Uint8Array(bytes);
  // Copy so the blob owns its bytes even if the caller reuses the buffer.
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

/** Load a synthesized WAV from disk through the asset protocol into a blob: URL. */
export async function loadTtsWavBlobUrl(path: string): Promise<WavObjectUrl> {
  const res = await fetch(ttsWavUrl(path));
  if (!res.ok) {
    throw new Error(`Failed to read synth WAV (${res.status})`);
  }
  return wavBlobUrl(await res.arrayBuffer());
}

/** Play until ended (or reject). Caller owns revoke timing for `url`. */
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
      reject(new Error("audio playback failed"));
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
      const msg =
        e instanceof DOMException
          ? e.message
          : e instanceof Error
            ? e.message
            : String(e);
      reject(new Error(msg || "audio playback failed"));
    });
  });
}
