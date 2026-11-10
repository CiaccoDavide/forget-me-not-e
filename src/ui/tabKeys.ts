/** Next tab index for a key in a tablist (#70), wrapping; null if not a tab key. */
export function tabKeyIndex(count: number, current: number, key: string, rtl: boolean): number | null {
  if (count <= 0) return null;
  const next = rtl ? "ArrowLeft" : "ArrowRight";
  const prev = rtl ? "ArrowRight" : "ArrowLeft";
  if (key === next) return (current + 1) % count;
  if (key === prev) return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}
