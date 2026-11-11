/** Settings → Weather location picker (#99, #153 multi-place). */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAppConfig } from "../app/config";
import {
  prefsFromAppConfig,
  setWeatherMapEnabled,
  setWeatherPrefs,
  weatherGeocode,
  type WeatherPlace,
  type WeatherPrefs,
  type WeatherSavedPlace,
  type WeatherUnits,
} from "./api";
import { clearTiles } from "./map/tiles";

type Props = {
  onOk?: (msg: string) => void;
  onError?: (msg: string) => void;
};

function samePlace(a: WeatherSavedPlace, lat: number, lon: number): boolean {
  return Math.abs(a.latitude - lat) < 0.00015 && Math.abs(a.longitude - lon) < 0.00015;
}

export function WeatherSettings({ onOk, onError }: Props) {
  const { t } = useTranslation();
  const [prefs, setPrefs] = useState<WeatherPrefs>({
    enabled: false,
    placeLabel: null,
    latitude: null,
    longitude: null,
    units: "celsius",
    savedPlaces: [],
  });
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<WeatherPlace[]>([]);
  const [busy, setBusy] = useState(false);
  const [searchBusy, setSearchBusy] = useState(false);
  const [mapEnabled, setMapEnabled] = useState(false);

  useEffect(() => {
    void getAppConfig()
      .then((c) => {
        setPrefs(prefsFromAppConfig(c));
        setMapEnabled(c.weatherMapEnabled === true);
      })
      .catch(() => {});
  }, []);

  const toggleMap = (next: boolean) => {
    setBusy(true);
    void setWeatherMapEnabled(next)
      .then(() => {
        setMapEnabled(next);
        if (!next) clearTiles();
        onOk?.(t(next ? "weather.map.turnedOn" : "weather.map.turnedOff"));
      })
      .catch((err) => onError?.(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };

  const search = () => {
    const q = query.trim();
    if (q.length < 2) return;
    setSearchBusy(true);
    setHits([]);
    void weatherGeocode(q)
      .then(setHits)
      .catch((err) =>
        onError?.(err instanceof Error ? err.message : String(err)),
      )
      .finally(() => setSearchBusy(false));
  };

  const pick = (place: WeatherPlace) => {
    setBusy(true);
    void setWeatherPrefs({
      placeLabel: place.label,
      latitude: place.latitude,
      longitude: place.longitude,
      units: prefs.units,
      makePrimary: true,
    })
      .then((next) => {
        setPrefs(next);
        setHits([]);
        setQuery("");
        onOk?.(t("weather.saved", { place: next.placeLabel ?? place.label }));
      })
      .catch((err) =>
        onError?.(err instanceof Error ? err.message : String(err)),
      )
      .finally(() => setBusy(false));
  };

  const setPrimary = (place: WeatherSavedPlace) => {
    setBusy(true);
    void setWeatherPrefs({
      placeLabel: place.label,
      latitude: place.latitude,
      longitude: place.longitude,
      units: prefs.units,
      makePrimary: true,
    })
      .then(setPrefs)
      .catch((err) =>
        onError?.(err instanceof Error ? err.message : String(err)),
      )
      .finally(() => setBusy(false));
  };

  const removePlace = (place: WeatherSavedPlace) => {
    setBusy(true);
    const nextSaved = prefs.savedPlaces.filter(
      (p) => !samePlace(p, place.latitude, place.longitude),
    );
    const clearingPrimary =
      prefs.latitude != null &&
      prefs.longitude != null &&
      samePlace(place, prefs.latitude, prefs.longitude);
    const nextPrimary = clearingPrimary ? nextSaved[0] ?? null : null;
    void setWeatherPrefs({
      placeLabel: clearingPrimary
        ? nextPrimary?.label ?? null
        : prefs.placeLabel,
      latitude: clearingPrimary
        ? (nextPrimary?.latitude ?? null)
        : prefs.latitude,
      longitude: clearingPrimary
        ? (nextPrimary?.longitude ?? null)
        : prefs.longitude,
      units: prefs.units,
      savedPlaces: nextSaved,
      makePrimary: clearingPrimary,
    })
      .then((next) => {
        setPrefs(next);
        onOk?.(t("weather.placeRemoved"));
      })
      .catch((err) =>
        onError?.(err instanceof Error ? err.message : String(err)),
      )
      .finally(() => setBusy(false));
  };

  const clear = () => {
    setBusy(true);
    void setWeatherPrefs({
      placeLabel: null,
      latitude: null,
      longitude: null,
      units: prefs.units,
      savedPlaces: [],
      makePrimary: true,
    })
      .then((next) => {
        setPrefs(next);
        onOk?.(t("weather.cleared"));
      })
      .catch((err) =>
        onError?.(err instanceof Error ? err.message : String(err)),
      )
      .finally(() => setBusy(false));
  };

  const setUnits = (units: WeatherUnits) => {
    setBusy(true);
    void setWeatherPrefs({
      placeLabel: prefs.placeLabel,
      latitude: prefs.latitude,
      longitude: prefs.longitude,
      units,
      makePrimary: false,
    })
      .then(setPrefs)
      .catch((err) =>
        onError?.(err instanceof Error ? err.message : String(err)),
      )
      .finally(() => setBusy(false));
  };

  return (
    <>
      <div className="insight-chart-title">{t("weather.settingsTitle")}</div>
      <p className="sync-help muted">{t("weather.settingsHelp")}</p>
      {prefs.enabled && prefs.placeLabel ? (
        <p className="sync-help">
          {t("weather.currentPlace", { place: prefs.placeLabel })}
        </p>
      ) : (
        <p className="sync-help muted">{t("weather.noPlace")}</p>
      )}
      {prefs.savedPlaces.length > 0 ? (
        <ul className="weather-saved-list" aria-label={t("weather.savedPlaces")}>
          {prefs.savedPlaces.map((p) => {
            const isPrimary =
              prefs.latitude != null &&
              prefs.longitude != null &&
              samePlace(p, prefs.latitude, prefs.longitude);
            return (
              <li key={`${p.label}-${p.latitude}`} className="weather-saved-row">
                <span>
                  {p.label}
                  {isPrimary ? (
                    <span className="muted"> · {t("weather.primary")}</span>
                  ) : null}
                </span>
                <span className="weather-saved-actions">
                  {!isPrimary ? (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={busy}
                      onClick={() => setPrimary(p)}
                    >
                      {t("weather.setPrimary")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy}
                    onClick={() => removePlace(p)}
                  >
                    {t("common.delete")}
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="sync-row settings-row-wrap">
        <input
          className="field settings-flex-1"
          value={query}
          placeholder={t("weather.searchPlaceholder")}
          aria-label={t("weather.searchPlaceholder")}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              search();
            }
          }}
        />
        <button
          type="button"
          className="btn"
          disabled={searchBusy || query.trim().length < 2}
          onClick={search}
        >
          {searchBusy ? t("common.working") : t("weather.search")}
        </button>
        {prefs.enabled || prefs.savedPlaces.length > 0 ? (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={clear}
          >
            {t("weather.clear")}
          </button>
        ) : null}
      </div>
      {hits.length > 0 ? (
        <ul className="weather-place-list" role="listbox" aria-label={t("weather.results")}>
          {hits.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                className="btn btn-ghost weather-place-hit"
                role="option"
                disabled={busy}
                onClick={() => pick(h)}
              >
                {h.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="insight-chart-title settings-mt-xl">{t("weather.units")}</div>
      <p className="sync-help muted">{t("weather.unitsHelp")}</p>
      <div className="sync-row settings-row-wrap">
        <button
          type="button"
          className={`btn${prefs.units === "celsius" ? " btn-primary" : ""}`}
          aria-pressed={prefs.units === "celsius"}
          disabled={busy}
          onClick={() => setUnits("celsius")}
        >
          {t("weather.unitsC")}
        </button>
        <button
          type="button"
          className={`btn${prefs.units === "fahrenheit" ? " btn-primary" : ""}`}
          aria-pressed={prefs.units === "fahrenheit"}
          disabled={busy}
          onClick={() => setUnits("fahrenheit")}
        >
          {t("weather.unitsF")}
        </button>
      </div>
      <div className="insight-chart-title settings-mt-xl">{t("weather.map.title")}</div>
      <label className="sync-check">
        <input
          type="checkbox"
          checked={mapEnabled}
          disabled={busy}
          onChange={(e) => toggleMap(e.target.checked)}
        />
        <span>{t("weather.map.settingsToggle")}</span>
      </label>
      <p className="sync-help muted">
        {t("weather.map.hosts", {
          hosts: "api.rainviewer.com, tilecache.rainviewer.com, gibs.earthdata.nasa.gov, api.open-meteo.com",
        })}
      </p>
    </>
  );
}
