import { invoke } from "@tauri-apps/api/core";

export async function applyPlatformDataset(): Promise<string> {
  const os = await invoke<string>("get_platform");
  document.documentElement.dataset.os = os;
  return os;
}

export function currentPlatform(): string {
  return document.documentElement.dataset.os ?? "unknown";
}

/** Hint for OS voice typing / dictation (local IME — not in-app STT). */
export function osDictationHint(os = currentPlatform()): string {
  switch (os) {
    case "macos":
      return "Press Fn twice (or your Dictation shortcut in System Settings).";
    case "windows":
      return "Press Win+H for voice typing.";
    case "linux":
      return "Use your desktop’s voice input / IME if configured.";
    default:
      return "Use your system’s voice input / IME if configured.";
  }
}

/** Best-effort start of OS voice typing (Windows Win+H; no-op elsewhere). */
export async function startOsDictation(): Promise<void> {
  try {
    await invoke("start_os_dictation");
  } catch {
    /* optional */
  }
}
