import { invoke } from "@tauri-apps/api/core";
import { t } from "../i18n";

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
      return t("dictation.osHintMac");
    case "windows":
      return t("dictation.osHintWindows");
    case "linux":
      return t("dictation.osHintLinux");
    default:
      return t("dictation.osHintOther");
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
