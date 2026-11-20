/**
 * Phone task board (#200): columns snap one per screen; this picks the
 * column in view from the scroll position (RTL scrolls negative).
 */
export function snapColumnIndex(opts: {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
  count: number;
}): number {
  const { scrollLeft, scrollWidth, clientWidth, count } = opts;
  const range = scrollWidth - clientWidth;
  if (count <= 1 || range <= 0) return 0;
  const step = range / (count - 1);
  const i = Math.round(Math.abs(scrollLeft) / step);
  return Math.min(count - 1, Math.max(0, i));
}
