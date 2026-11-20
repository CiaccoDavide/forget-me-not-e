/**
 * Assist on phones (#187): long on-device generations stop cleanly when the
 * phone runs hot (PowerManager THERMAL_STATUS_SEVERE or worse) or the battery
 * is at 15 % or less and not charging; the partial reply stays with Retry.
 * Heavy recipes (Weekly review) can wait for a charger.
 * Native side: `FmnAndroid.powerState()` → JSON {level, charging, thermal}.
 */
export type PowerState = { level: number; charging: boolean; thermal: number };
export type PowerStopReason = "thermal" | "battery";

/** PowerManager.THERMAL_STATUS_SEVERE. */
export const THERMAL_SEVERE = 3;
export const LOW_BATTERY_PERCENT = 15;

export function powerStopReason(s: PowerState | null): PowerStopReason | null {
  if (!s) return null;
  if (s.thermal >= THERMAL_SEVERE) return "thermal";
  if (!s.charging && s.level >= 0 && s.level <= LOW_BATTERY_PERCENT) return "battery";
  return null;
}

export function heavyRecipeNeedsConfirm(o: {
  heavy: boolean;
  chargingOnly: boolean;
  charging: boolean | null;
}): boolean {
  return o.heavy && o.chargingOnly && o.charging === false;
}

export function parsePowerState(raw: string | null | undefined): PowerState | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    if (typeof v.level !== "number" || typeof v.charging !== "boolean" || typeof v.thermal !== "number") {
      return null;
    }
    return { level: v.level, charging: v.charging, thermal: v.thermal };
  } catch {
    return null;
  }
}

/** Current power state from the Android bridge; null elsewhere. */
export function readPowerState(): PowerState | null {
  try {
    const bridge = window.FmnAndroid as { powerState?: () => string } | undefined;
    return bridge?.powerState ? parsePowerState(bridge.powerState()) : null;
  } catch {
    return null;
  }
}
