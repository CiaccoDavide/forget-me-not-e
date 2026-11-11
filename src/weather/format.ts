/** Display helpers for Weather mode (#153). */
import type { WeatherUnits } from "./api";

export function formatTemp(n: number, units: WeatherUnits | string): string {
  const v = Math.round(n);
  return units === "fahrenheit" ? `${v}°F` : `${v}°C`;
}

export function formatWind(n: number, units: WeatherUnits | string): string {
  const v = Math.round(n);
  return units === "fahrenheit" ? `${v} mph` : `${v} km/h`;
}

export function formatPrecip(n: number, units: WeatherUnits | string): string {
  if (units === "fahrenheit") {
    return `${n.toFixed(n >= 1 ? 1 : 2)} in`;
  }
  return `${n.toFixed(n >= 10 ? 0 : 1)} mm`;
}

export function formatPressure(hpa: number): string {
  return `${Math.round(hpa)} hPa`;
}

export function formatVisibility(meters: number, units: WeatherUnits | string): string {
  if (units === "fahrenheit") {
    const miles = meters / 1609.34;
    return `${miles >= 10 ? Math.round(miles) : miles.toFixed(1)} mi`;
  }
  const km = meters / 1000;
  return `${km >= 10 ? Math.round(km) : km.toFixed(1)} km`;
}

export function windCompass(degrees: number | null | undefined): string {
  if (degrees == null || !Number.isFinite(degrees)) return "—";
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const i = Math.round((((degrees % 360) + 360) % 360) / 45) % 8;
  return dirs[i]!;
}

export function formatClock(
  iso: string | null | undefined,
  locale: string,
  hour12?: boolean,
): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: hour12 ?? undefined,
  });
}

export function formatWeekday(date: string, locale: string): string {
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString(locale, { weekday: "short" });
}

export function dayLengthLabel(
  sunrise: string | null | undefined,
  sunset: string | null | undefined,
): string | null {
  if (!sunrise || !sunset) return null;
  const a = new Date(sunrise).getTime();
  const b = new Date(sunset).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return null;
  const mins = Math.round((b - a) / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}
