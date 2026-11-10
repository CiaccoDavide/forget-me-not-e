/** Settings → Weather location picker (#99). */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAppConfig } from "../app/config";
import {
  prefsFromAppConfig,
  setWeatherPrefs,
  weatherGeocode,
  type WeatherPlace,
  type WeatherPrefs,
  type WeatherUnits,
} from "./api";

type Props = {
  onOk?: (msg: string) => void;
  onError?: (msg: string) => void;
};

export function WeatherSettings({ onOk, onError }: Props) {
  const { t } = useTranslation();
  const [prefs, setPrefs] = useState<WeatherPrefs>({
    enabled: false,
    placeLabel: null,
    latitude: null,
    longitude: null,
    units: "celsius",
  });
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<WeatherPlace[]>([]);
  const [busy, setBusy] = useState(false);
  const [searchBusy, setSearchBusy] = useState(false);

  useEffect(() => {
    void getAppConfig()
      .then((c) => setPrefs(prefsFromAppConfig(c)))
      .catch(() => {});
  }, []);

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

  const clear = () => {
    setBusy(true);
    void setWeatherPrefs({
      placeLabel: null,
      latitude: null,
      longitude: null,
      units: prefs.units,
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
        {prefs.enabled ? (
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
    </>
  );
}
