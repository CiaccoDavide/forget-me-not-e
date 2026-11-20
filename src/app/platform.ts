import { invoke } from "@tauri-apps/api/core";
import { useSyncExternalStore } from "react";
import { t } from "../i18n";

/** Keys shared with Rust `Capabilities` (#137). */
export const CAPABILITY_KEYS = [
  "tray",
  "globalShortcut",
  "backgroundAgent",
  "sidecars",
  "assist",
  "dictation",
  "readAloud",
  "needle",
  "gitSync",
  "s3Media",
  "revealInFileManager",
  "multiWindow",
  "folderPicker",
  "printToPdf",
  "hover",
  "physicalKeyboard",
  "shareTarget",
  "scheduledNotifications",
] as const;

export type CapabilityKey = (typeof CAPABILITY_KEYS)[number];

export type FormFactor = "desktop" | "tablet" | "phone";

/** Layout breakpoints (#139) — phone &lt; 600, tablet &lt; 1000, else desktop. */
export const FORM_BREAKPOINTS = {
  phone: 600,
  tablet: 1000,
} as const;

export type Capabilities = Record<CapabilityKey, boolean>;

/** Desktop defaults — must match Rust `Capabilities::desktop()` (selftest). */
export const DESKTOP_CAPABILITIES: Capabilities = {
  tray: true,
  globalShortcut: true,
  backgroundAgent: true,
  sidecars: true,
  assist: true,
  dictation: true,
  readAloud: true,
  needle: true,
  gitSync: true,
  s3Media: true,
  revealInFileManager: true,
  multiWindow: true,
  folderPicker: true,
  printToPdf: true,
  hover: true,
  physicalKeyboard: true,
  shareTarget: false,
  scheduledNotifications: true,
};

let caps: Capabilities = { ...DESKTOP_CAPABILITIES };
let formFactor: FormFactor = "desktop";
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function getCapabilities(): Capabilities {
  return caps;
}

export function getFormFactor(): FormFactor {
  return formFactor;
}

export function hasCapability(key: CapabilityKey): boolean {
  return caps[key] === true;
}

export function subscribeCapabilities(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  return () => listeners.delete(onStoreChange);
}

export function useCapability(key: CapabilityKey): boolean {
  return useSyncExternalStore(
    subscribeCapabilities,
    () => caps[key] === true,
    () => DESKTOP_CAPABILITIES[key] === true,
  );
}

export function useFormFactor(): FormFactor {
  return useSyncExternalStore(
    subscribeCapabilities,
    () => formFactor,
    () => "desktop" as FormFactor,
  );
}

/** Viewport + pointer heuristic (does not replace compile-time caps). */
export function detectFormFactor(): FormFactor {
  if (typeof window === "undefined") return "desktop";
  const width = window.innerWidth;
  const coarse =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  if (width < FORM_BREAKPOINTS.phone) return "phone";
  // Coarse + still fairly narrow → phone (typical portrait phone CSS px).
  if (coarse && width < 700) return "phone";
  if (width < FORM_BREAKPOINTS.tablet || coarse) return "tablet";
  return "desktop";
}

/** Recompute form factor (resize / orientation) and update `data-form-factor`. */
export function refreshFormFactor(): FormFactor {
  const next = detectFormFactor();
  const changed = next !== formFactor;
  formFactor = next;
  if (typeof document !== "undefined") {
    document.documentElement.dataset.formFactor = formFactor;
    // Phone layout uses comfortable density (issue #139).
    if (formFactor === "phone") {
      document.documentElement.dataset.density = "comfortable";
    }
  }
  if (changed) emit();
  return formFactor;
}

/** Listen for viewport changes; returns unsubscribe. */
export function startFormFactorListener(): () => void {
  if (typeof window === "undefined") return () => {};
  const onChange = () => {
    refreshFormFactor();
  };
  window.addEventListener("resize", onChange);
  window.addEventListener("orientationchange", onChange);
  refreshFormFactor();
  return () => {
    window.removeEventListener("resize", onChange);
    window.removeEventListener("orientationchange", onChange);
  };
}

export async function applyPlatformDataset(): Promise<string> {
  const os = await invoke<string>("get_platform");
  document.documentElement.dataset.os = os;
  return os;
}

export async function loadCapabilities(): Promise<Capabilities> {
  try {
    const remote = await invoke<Capabilities>("get_capabilities");
    caps = { ...DESKTOP_CAPABILITIES, ...remote };
  } catch {
    caps = { ...DESKTOP_CAPABILITIES };
  }
  refreshFormFactor();
  // Runtime pointer refinements for hover / keyboard on mobile WebViews.
  if (formFactor !== "desktop") {
    if (!window.matchMedia("(hover: hover)").matches) caps = { ...caps, hover: false };
    if (!window.matchMedia("(pointer: fine)").matches) {
      caps = { ...caps, physicalKeyboard: false };
    }
  }
  emit();
  return caps;
}

export function currentPlatform(): string {
  return document.documentElement.dataset.os ?? "unknown";
}

/** Android / iOS: on-device storage, metered data, phone RAM tiers. */
export function isMobilePlatform(os = currentPlatform()): boolean {
  return os === "android" || os === "ios";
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
