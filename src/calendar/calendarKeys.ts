import { addDays, startOfWeek } from "./dates";

/**
 * Date the month grid moves to for a key (#67), or null if the key isn't a
 * navigation key. Left/Right are mirrored in right-to-left layouts.
 */
export function calendarKeyMove(selected: Date, key: string, rtl = false): Date | null {
  const k = rtl && key === "ArrowLeft" ? "ArrowRight" : rtl && key === "ArrowRight" ? "ArrowLeft" : key;
  switch (k) {
    case "ArrowRight":
      return addDays(selected, 1);
    case "ArrowLeft":
      return addDays(selected, -1);
    case "ArrowDown":
      return addDays(selected, 7);
    case "ArrowUp":
      return addDays(selected, -7);
    case "Home":
      return startOfWeek(selected);
    case "End":
      return addDays(startOfWeek(selected), 6);
    case "PageDown":
    case "PageUp": {
      const step = k === "PageDown" ? 1 : -1;
      const y = selected.getFullYear();
      const m = selected.getMonth() + step;
      const last = new Date(y, m + 1, 0).getDate();
      return new Date(y, m, Math.min(selected.getDate(), last));
    }
    default:
      return null;
  }
}

/** "9:00-10:30" → minutes since midnight; null if invalid or end ≤ start. */
export function parseTimeRange(text: string): { startMins: number; endMins: number } | null {
  const m = text.trim().match(/^(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const [h1, m1, h2, m2] = m.slice(1).map(Number);
  if (h1 > 23 || h2 > 24 || m1 > 59 || m2 > 59) return null;
  const startMins = h1 * 60 + m1;
  const endMins = h2 * 60 + m2;
  if (endMins <= startMins || endMins > 24 * 60) return null;
  return { startMins, endMins };
}
