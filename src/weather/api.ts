/** Weather prefs + Open-Meteo commands (#99). */
import { invoke } from "@tauri-apps/api/core";

export type WeatherUnits = "celsius" | "fahrenheit";

export type WeatherPlace = {
  id: number;
  name: string;
  country: string | null;
  admin1: string | null;
  latitude: number;
  longitude: number;
  label: string;
};

export type WeatherPrefs = {
  enabled: boolean;
  placeLabel: string | null;
  latitude: number | null;
  longitude: number | null;
  units: WeatherUnits;
};

export type WeatherCurrent = {
  temperature: number;
  weatherCode: number;
  windSpeed: number | null;
  time: string | null;
};

export type WeatherDaily = {
  date: string;
  weatherCode: number;
  tempMax: number;
  tempMin: number;
};

export type WeatherForecast = {
  placeLabel: string;
  latitude: number;
  longitude: number;
  units: WeatherUnits;
  current: WeatherCurrent;
  daily: WeatherDaily[];
  fetchedAtMs: number;
  cached: boolean;
};

export async function weatherGeocode(query: string): Promise<WeatherPlace[]> {
  return invoke<WeatherPlace[]>("weather_geocode", { query });
}

export async function weatherForecast(
  force = false,
): Promise<WeatherForecast> {
  return invoke<WeatherForecast>("weather_forecast", { force });
}

export async function setWeatherPrefs(opts: {
  placeLabel?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  units?: WeatherUnits;
}): Promise<WeatherPrefs> {
  return invoke<WeatherPrefs>("set_weather_prefs", {
    placeLabel: opts.placeLabel ?? null,
    latitude: opts.latitude ?? null,
    longitude: opts.longitude ?? null,
    units: opts.units ?? null,
  });
}

export function prefsFromAppConfig(c: {
  weatherPlaceLabel?: string | null;
  weatherLatitude?: number | null;
  weatherLongitude?: number | null;
  weatherUnits?: string | null;
}): WeatherPrefs {
  const placeLabel = c.weatherPlaceLabel?.trim() || null;
  const latitude =
    typeof c.weatherLatitude === "number" ? c.weatherLatitude : null;
  const longitude =
    typeof c.weatherLongitude === "number" ? c.weatherLongitude : null;
  const units: WeatherUnits =
    c.weatherUnits === "fahrenheit" ? "fahrenheit" : "celsius";
  return {
    enabled: Boolean(placeLabel && latitude != null && longitude != null),
    placeLabel,
    latitude,
    longitude,
    units,
  };
}
