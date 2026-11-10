/**
 * Run: npx vite-node src/weather/summary.selftest.ts
 * Weather command summary formatter (#102).
 */
import { formatWeatherReport } from "./summary";
import type { WeatherForecast } from "./api";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const sample: WeatherForecast = {
  placeLabel: "Milan, Italy",
  latitude: 45.46,
  longitude: 9.19,
  units: "celsius",
  current: {
    temperature: 18.4,
    weatherCode: 0,
    windSpeed: 10,
    time: "2026-11-10T12:00",
  },
  daily: [
    { date: "2026-11-10", weatherCode: 0, tempMax: 20, tempMin: 12 },
    { date: "2026-11-11", weatherCode: 61, tempMax: 17, tempMin: 10 },
    { date: "2026-11-12", weatherCode: 3, tempMax: 15, tempMin: 9 },
  ],
  fetchedAtMs: 0,
  cached: false,
};

const text = formatWeatherReport(sample, (code) =>
  code === 0 ? "clear" : code === 61 ? "rain" : "overcast",
);
assert(text.includes("Milan, Italy"), "place");
assert(text.includes("18°C"), "current temp rounded");
assert(text.includes("clear"), "current condition");
assert(text.includes("rain"), "next day rain");
assert(text.split(". ").length >= 3, "multi-day");

console.log("summary.selftest: ok");
