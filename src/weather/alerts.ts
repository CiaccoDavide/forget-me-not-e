/**
 * Local derived weather attention lines (#153).
 * Not official warnings — thresholds only.
 */
import type { WeatherForecast } from "./api";

export type WeatherAlert = {
  id: string;
  /** i18n key under weather.alert.* */
  key: string;
};

export function deriveWeatherAlerts(f: WeatherForecast): WeatherAlert[] {
  const out: WeatherAlert[] = [];
  const gusts = f.current.windGusts;
  const wind = f.current.windSpeed;
  const uv = f.current.uvIndex ?? f.daily[0]?.uvMax ?? null;
  const precip =
    f.current.precipitation ??
    f.hourly?.[0]?.precip ??
    f.minutely?.find((m) => m.precipitation > 0)?.precipitation ??
    null;
  const code = f.current.weatherCode;
  const temp = f.current.temperature;
  const units = f.units;

  const gustThreshold = units === "fahrenheit" ? 45 : 70; // mph / kmh
  const windThreshold = units === "fahrenheit" ? 35 : 55;
  if ((gusts != null && gusts >= gustThreshold) || (wind != null && wind >= windThreshold)) {
    out.push({ id: "gusts", key: "weather.alert.gusts" });
  }

  const rainHeavy = units === "fahrenheit" ? 0.2 : 5; // in/h approx vs mm
  if (precip != null && precip >= rainHeavy) {
    out.push({ id: "rain", key: "weather.alert.heavyRain" });
  } else if (code >= 65 && code <= 67) {
    out.push({ id: "rain", key: "weather.alert.heavyRain" });
  }

  const frost = units === "fahrenheit" ? 32 : 0;
  if (temp <= frost && (code === 71 || code === 73 || code === 75 || temp < frost)) {
    out.push({ id: "frost", key: "weather.alert.frost" });
  }

  if (uv != null && uv >= 8) {
    out.push({ id: "uv", key: "weather.alert.highUv" });
  }

  return out;
}
