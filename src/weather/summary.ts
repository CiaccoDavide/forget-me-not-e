/** Plain-language forecast line for Command overlay (#102). */
import type { WeatherForecast } from "./api";
import { weatherCondition } from "./wmo";

function temp(n: number, units: string): string {
  const v = Math.round(n);
  return units === "fahrenheit" ? `${v}°F` : `${v}°C`;
}

function weekday(date: string): string {
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString("en", { weekday: "short" });
}

/** Short English summary for Needle / voice; conditionLabel maps WMO → words. */
export function formatWeatherReport(
  forecast: WeatherForecast,
  conditionLabel: (code: number) => string = (code) =>
    weatherCondition(code).labelKey.replace(/^weather\.condition\./, ""),
): string {
  const now = conditionLabel(forecast.current.weatherCode);
  const today = `${forecast.placeLabel}: ${temp(forecast.current.temperature, forecast.units)}, ${now}`;
  const days = forecast.daily.slice(0, 4).map((d) => {
    const label = conditionLabel(d.weatherCode);
    return `${weekday(d.date)} ${temp(d.tempMax, forecast.units)}/${temp(d.tempMin, forecast.units)} ${label}`;
  });
  return [today, ...days].join(". ");
}
