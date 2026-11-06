/** Format milliseconds as H:MM:SS or M:SS when under 1h. */
export function formatMs(ms: number, opts?: { alwaysHours?: boolean }): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0 || opts?.alwaysHours) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatTrayLeft(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export type Hms = { h: number; m: number; s: number };

export function msToHms(ms: number): Hms {
  const total = Math.max(0, Math.round(ms / 1000));
  return {
    h: Math.floor(total / 3600),
    m: Math.floor((total % 3600) / 60),
    s: total % 60,
  };
}

export function hmsToMs(h: number, m: number, s: number): number {
  const hh = Math.max(0, Math.floor(h) || 0);
  const mm = Math.min(59, Math.max(0, Math.floor(m) || 0));
  const ss = Math.min(59, Math.max(0, Math.floor(s) || 0));
  return ((hh * 3600 + mm * 60 + ss) * 1000) || 1000;
}

export function clampDurationMs(ms: number, maxMs = 12 * 3600_000): number {
  return Math.min(maxMs, Math.max(1000, Math.round(ms)));
}

export function msToMinutesRounded(ms: number): number {
  return Math.min(180, Math.max(1, Math.round(ms / 60_000) || 1));
}
