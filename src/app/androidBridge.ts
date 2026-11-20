/**
 * Android system bars (#189). The WebView reports `env(safe-area-inset-*)`
 * as 0 even though the app draws edge-to-edge, so `MainActivity` measures
 * the real insets and hands them over through a small JS bridge:
 *
 * - `window.FmnAndroid.getInsets()` → JSON `{top,right,bottom,left}` (CSS px)
 * - native calls `window.__fmnInsets(insets)` whenever they change
 * - `window.FmnAndroid.setDarkSystemBars(dark)` picks light/dark bar icons
 *   for the app theme (the system default follows the OS theme instead).
 */

export type Insets = { top: number; right: number; bottom: number; left: number };

type AndroidBridge = {
  getInsets(): string;
  setDarkSystemBars(dark: boolean): void;
};

declare global {
  interface Window {
    FmnAndroid?: AndroidBridge;
    __fmnInsets?: (insets: Insets) => void;
  }
}

const SIDES = ["top", "right", "bottom", "left"] as const;

const px = (n: number) => `${Number.isFinite(n) && n > 0 ? Math.round(n) : 0}px`;

/** `--safe-*` values for a set of insets (invalid values → 0px). */
export function insetsToCss(i: Insets): Record<string, string> {
  return Object.fromEntries(SIDES.map((s) => [`--safe-${s}`, px(i[s])]));
}

/** Parse the bridge's JSON; null when it's missing or malformed. */
export function parseInsets(raw: string | null | undefined): Insets | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    if (!SIDES.every((s) => typeof v[s] === "number")) return null;
    return v as unknown as Insets;
  } catch {
    return null;
  }
}

export function applyAndroidInsets(
  insets: Insets,
  style: Pick<CSSStyleDeclaration, "setProperty"> = document.documentElement.style,
): void {
  for (const [k, v] of Object.entries(insetsToCss(insets))) style.setProperty(k, v);
}

/** Start listening for inset changes (no-op outside the Android app). */
export function startAndroidInsets(): void {
  const bridge = window.FmnAndroid;
  if (!bridge) return;
  window.__fmnInsets = (insets) => applyAndroidInsets(insets);
  const now = parseInsets(bridge.getInsets());
  if (now) applyAndroidInsets(now);
}

/** Light icons on dark themes and vice versa (no-op outside Android). */
export function setAndroidSystemBars(mode: "dark" | "light"): void {
  try {
    window.FmnAndroid?.setDarkSystemBars(mode === "dark");
  } catch {
    /* bridge unavailable */
  }
}
