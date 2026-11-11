/**
 * Run: npx vite-node src/weather/alerts.selftest.ts
 */
import { deriveWeatherAlerts } from "./alerts";
import type { WeatherForecast } from "./api";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const base: WeatherForecast = {
  placeLabel: "Test",
  latitude: 0,
  longitude: 0,
  units: "celsius",
  current: {
    temperature: 20,
    weatherCode: 0,
    windSpeed: 10,
    time: null,
  },
  daily: [],
  fetchedAtMs: 0,
  cached: false,
};

assert(deriveWeatherAlerts(base).length === 0, "quiet");

const gusty = {
  ...base,
  current: { ...base.current, windGusts: 80 },
};
assert(
  deriveWeatherAlerts(gusty).some((a) => a.id === "gusts"),
  "gusts",
);

const hotUv = {
  ...base,
  current: { ...base.current, uvIndex: 9 },
};
assert(deriveWeatherAlerts(hotUv).some((a) => a.id === "uv"), "uv");

const frost = {
  ...base,
  current: { ...base.current, temperature: -2, weatherCode: 71 },
};
assert(deriveWeatherAlerts(frost).some((a) => a.id === "frost"), "frost");

console.log("weather/alerts.selftest: ok");
