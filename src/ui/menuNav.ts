/** Next focused menu item index for a key (#66). Skips disabled items, wraps. -1 = none. */
export function menuNavIndex(disabled: readonly boolean[], current: number, key: string): number {
  const n = disabled.length;
  const enabled = (i: number) => i >= 0 && i < n && !disabled[i];
  const step = (from: number, dir: 1 | -1) => {
    for (let k = 1; k <= n; k += 1) {
      const i = (((from + dir * k) % n) + n) % n;
      if (enabled(i)) return i;
    }
    return -1;
  };
  switch (key) {
    case "ArrowDown":
      return step(current < 0 ? -1 : current, 1);
    case "ArrowUp":
      return step(current < 0 ? 0 : current, -1);
    case "Home":
      return step(-1, 1);
    case "End":
      return step(n, -1);
    default:
      return current;
  }
}
