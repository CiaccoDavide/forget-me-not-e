/** Sidebar width bounds and keyboard resizing (#68). */
export const SIDEBAR_MIN = 180;
export const SIDEBAR_MAX = 420;
export const SIDEBAR_DEFAULT = 240;
const STEP = 16;

export function clampSidebarWidth(px: number): number {
  if (!Number.isFinite(px)) return SIDEBAR_DEFAULT;
  return Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, px)));
}

/** New width for a key on the resize handle, or null if not a resize key. */
export function sidebarWidthForKey(width: number, key: string, rtl: boolean): number | null {
  // The sidebar sits at the inline start; "towards the content" widens it.
  const widen = rtl ? "ArrowLeft" : "ArrowRight";
  const narrow = rtl ? "ArrowRight" : "ArrowLeft";
  switch (key) {
    case widen:
      return clampSidebarWidth(width + STEP);
    case narrow:
      return clampSidebarWidth(width - STEP);
    case "Home":
      return SIDEBAR_MIN;
    case "End":
      return SIDEBAR_MAX;
    default:
      return null;
  }
}
