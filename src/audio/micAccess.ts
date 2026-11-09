import { invoke } from "@tauri-apps/api/core";

export const MIC_DENIED_HINT =
  "Microphone blocked. Allow it in System Settings → Privacy & Security → Microphone for “Forget me not(e)” (and Cursor/Terminal if you run tauri_dev from there), then restart the app.";

export function isMicPermissionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /not allowed|permission|denied|NotAllowedError/i.test(msg);
}

export function micErrorMessage(err: unknown): string {
  if (isMicPermissionError(err)) return MIC_DENIED_HINT;
  return err instanceof Error ? err.message : String(err);
}

/** Acquire mic stream with fallback constraints; throws a user-facing Error on failure. */
export async function getMicrophoneStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      "Microphone API unavailable in this window. Try a packaged build, or restart after granting mic access.",
    );
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
      video: false,
    });
  } catch (first) {
    // Some WebViews reject constrained audio but accept a bare { audio: true }.
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
    } catch (second) {
      if (isMicPermissionError(second) || isMicPermissionError(first)) {
        try {
          await invoke("open_microphone_settings");
        } catch {
          /* optional */
        }
        throw new Error(MIC_DENIED_HINT, { cause: second });
      }
      throw second instanceof Error ? second : new Error(String(second));
    }
  }
}
