/** Weather prefs + Open-Meteo commands (#99, #153). */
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

export type WeatherSavedPlace = {
  label: string;
  latitude: number;
  longitude: number;
};

export type WeatherPrefs = {
  enabled: boolean;
  placeLabel: string | null;
  latitude: number | null;
  longitude: number | null;
  units: WeatherUnits;
  savedPlaces: WeatherSavedPlace[];
};

export type WeatherCurrent = {
  temperature: number;
  weatherCode: number;
  windSpeed: number | null;
  time: string | null;
  feelsLike?: number | null;
  humidity?: number | null;
  pressure?: number | null;
  visibility?: number | null;
  cloudCover?: number | null;
  windDirection?: number | null;
  windGusts?: number | null;
  dewPoint?: number | null;
  uvIndex?: number | null;
  isDay?: boolean | null;
  precipitation?: number | null;
};

export type WeatherHourly = {
  time: string;
  temperature: number;
  feelsLike?: number | null;
  weatherCode: number;
  precipProbability?: number | null;
  precip?: number | null;
  windSpeed?: number | null;
  uvIndex?: number | null;
  isDay?: boolean | null;
};

export type WeatherMinutely = {
  time: string;
  precipitation: number;
};

export type WeatherDaily = {
  date: string;
  weatherCode: number;
  tempMax: number;
  tempMin: number;
  sunrise?: string | null;
  sunset?: string | null;
  precipSum?: number | null;
  precipProbability?: number | null;
  windMax?: number | null;
  uvMax?: number | null;
};

export type WeatherAirQuality = {
  europeanAqi?: number | null;
  usAqi?: number | null;
  pm25?: number | null;
  pm10?: number | null;
  ozone?: number | null;
  time?: string | null;
};

export type WeatherForecast = {
  placeLabel: string;
  latitude: number;
  longitude: number;
  units: WeatherUnits;
  current: WeatherCurrent;
  daily: WeatherDaily[];
  hourly?: WeatherHourly[];
  minutely?: WeatherMinutely[];
  airQuality?: WeatherAirQuality | null;
  fetchedAtMs: number;
  cached: boolean;
};

export async function weatherGeocode(query: string): Promise<WeatherPlace[]> {
  return invoke<WeatherPlace[]>("weather_geocode", { query });
}

export async function weatherForecast(
  force = false,
  place?: { latitude: number; longitude: number; placeLabel: string } | null,
): Promise<WeatherForecast> {
  return invoke<WeatherForecast>("weather_forecast", {
    force,
    latitude: place?.latitude ?? null,
    longitude: place?.longitude ?? null,
    placeLabel: place?.placeLabel ?? null,
  });
}

export async function setWeatherPrefs(opts: {
  placeLabel?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  units?: WeatherUnits;
  savedPlaces?: WeatherSavedPlace[] | null;
  makePrimary?: boolean;
}): Promise<WeatherPrefs> {
  return invoke<WeatherPrefs>("set_weather_prefs", {
    placeLabel: opts.placeLabel ?? null,
    latitude: opts.latitude ?? null,
    longitude: opts.longitude ?? null,
    units: opts.units ?? null,
    savedPlaces: opts.savedPlaces ?? null,
    makePrimary: opts.makePrimary ?? true,
  });
}

export function prefsFromAppConfig(c: {
  weatherPlaceLabel?: string | null;
  weatherLatitude?: number | null;
  weatherLongitude?: number | null;
  weatherUnits?: string | null;
  weatherSavedPlaces?: WeatherSavedPlace[] | null;
}): WeatherPrefs {
  const placeLabel = c.weatherPlaceLabel?.trim() || null;
  const latitude =
    typeof c.weatherLatitude === "number" ? c.weatherLatitude : null;
  const longitude =
    typeof c.weatherLongitude === "number" ? c.weatherLongitude : null;
  const units: WeatherUnits =
    c.weatherUnits === "fahrenheit" ? "fahrenheit" : "celsius";
  const savedPlaces = Array.isArray(c.weatherSavedPlaces)
    ? c.weatherSavedPlaces.filter(
        (p) =>
          p &&
          typeof p.label === "string" &&
          p.label.trim() &&
          typeof p.latitude === "number" &&
          typeof p.longitude === "number",
      )
    : [];
  return {
    enabled: Boolean(placeLabel && latitude != null && longitude != null),
    placeLabel,
    latitude,
    longitude,
    units,
    savedPlaces,
  };
}
