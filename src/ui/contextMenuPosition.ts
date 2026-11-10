/** Clamp a fixed-position context menu into the viewport (#94). */
export function clampMenuPosition(
  x: number,
  y: number,
  menuW: number,
  menuH: number,
  vw: number,
  vh: number,
  pad = 8,
): { left: number; top: number } {
  const left = Math.min(Math.max(pad, x), Math.max(pad, vw - menuW - pad));
  const top = Math.min(Math.max(pad, y), Math.max(pad, vh - menuH - pad));
  return { left, top };
}
