/**
 * Daily challenges (#154): one seed per local day and game variant, so the
 * same puzzle comes up all day, offline, on every device.
 */
export function dailySeed(dayKey: string, salt: string): number {
  let h = 2166136261;
  for (const ch of `${dayKey}:${salt}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
