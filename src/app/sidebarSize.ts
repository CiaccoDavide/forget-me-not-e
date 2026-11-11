/** Sidebar width bounds, collapse threshold, and keyboard resizing (#68, #152). */
export const SIDEBAR_MIN = 180;
export const SIDEBAR_MAX = 420;
export const SIDEBAR_DEFAULT = 240;
/** Collapsed icon rail width (#152). */
export const SIDEBAR_COLLAPSED = 52;
/** Dragging the resize handle below this snaps to collapsed. */
export const SIDEBAR_COLLAPSE_THRESHOLD = 140;
const STEP = 16;

export function clampSidebarWidth(px: number): number {
  if (!Number.isFinite(px)) return SIDEBAR_DEFAULT;
  return Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, px)));
}

export type SidebarDragResult = {
  width: number;
  collapsed: boolean;
};

/**
 * Map a drag from `startWidth` by `delta` (positive = widen toward content).
 * When starting collapsed, any outward drag expands to `lastExpandedWidth`.
 */
export function resolveSidebarDrag(
  startWidth: number,
  delta: number,
  opts: { collapsed: boolean; lastExpandedWidth: number },
): SidebarDragResult {
  if (opts.collapsed) {
    if (delta > 4) {
      return {
        width: clampSidebarWidth(opts.lastExpandedWidth),
        collapsed: false,
      };
    }
    return { width: SIDEBAR_COLLAPSED, collapsed: true };
  }
  const next = startWidth + delta;
  if (next < SIDEBAR_COLLAPSE_THRESHOLD) {
    return { width: SIDEBAR_COLLAPSED, collapsed: true };
  }
  return { width: clampSidebarWidth(next), collapsed: false };
}

/**
 * New width for a key on the resize handle, or null if not a resize key.
 * Returns `{ width, collapsed }` so Home/narrow-past-min can collapse (#152).
 */
export function sidebarResizeForKey(
  width: number,
  key: string,
  rtl: boolean,
  opts: { collapsed: boolean; lastExpandedWidth: number },
): SidebarDragResult | null {
  const widen = rtl ? "ArrowLeft" : "ArrowRight";
  const narrow = rtl ? "ArrowRight" : "ArrowLeft";
  if (opts.collapsed) {
    if (key === widen || key === "End") {
      return {
        width:
          key === "End"
            ? SIDEBAR_MAX
            : clampSidebarWidth(opts.lastExpandedWidth),
        collapsed: false,
      };
    }
    if (key === narrow || key === "Home") {
      return { width: SIDEBAR_COLLAPSED, collapsed: true };
    }
    return null;
  }
  switch (key) {
    case widen:
      return { width: clampSidebarWidth(width + STEP), collapsed: false };
    case narrow: {
      const next = width - STEP;
      if (next < SIDEBAR_MIN) {
        return { width: SIDEBAR_COLLAPSED, collapsed: true };
      }
      return { width: clampSidebarWidth(next), collapsed: false };
    }
    case "Home":
      return { width: SIDEBAR_COLLAPSED, collapsed: true };
    case "End":
      return { width: SIDEBAR_MAX, collapsed: false };
    default:
      return null;
  }
}

/** New width for a key on the resize handle, or null if not a resize key. */
export function sidebarWidthForKey(
  width: number,
  key: string,
  rtl: boolean,
): number | null {
  const r = sidebarResizeForKey(width, key, rtl, {
    collapsed: false,
    lastExpandedWidth: width,
  });
  if (r == null) return null;
  if (r.collapsed) return SIDEBAR_MIN; // legacy callers stay within clamp
  return r.width;
}
