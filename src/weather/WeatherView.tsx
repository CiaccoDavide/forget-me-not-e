/** Weather mainMode panel (#101, #153). Brief strip unchanged. */
import { ArrowLeft, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAppConfig } from "../app/config";
import { IconBtn } from "../ui/IconBtn";
import { deriveWeatherAlerts } from "./alerts";
import {
  prefsFromAppConfig,
  weatherForecast,
  type WeatherForecast,
  type WeatherPrefs,
  type WeatherSavedPlace,
} from "./api";
import {
  dayLengthLabel,
  formatClock,
  formatPrecip,
  formatPressure,
  formatTemp,
  formatVisibility,
  formatWeekday,
  formatWind,
  windCompass,
} from "./format";
import { WeatherMap } from "./map/WeatherMap";
import { WeatherSettings } from "./WeatherSettings";
import { weatherCondition } from "./wmo";
import "./weather.css";

type Props = {
  onClose: () => void;
  onError?: (message: string) => void;
  onOk?: (message: string) => void;
};

export function WeatherView({ onClose, onError, onOk }: Props) {
  const { t, i18n } = useTranslation();
  const [prefs, setPrefs] = useState<WeatherPrefs | null>(null);
  const [viewPlace, setViewPlace] = useState<WeatherSavedPlace | null>(null);
  const [forecast, setForecast] = useState<WeatherForecast | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsPlace, setNeedsPlace] = useState(false);
  const [editPlace, setEditPlace] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [mapEnabled, setMapEnabled] = useState(false);

  const load = useCallback(
    async (force: boolean, place?: WeatherSavedPlace | null) => {
      setLoading(true);
      setError(null);
      try {
        const c = await getAppConfig();
        const nextPrefs = prefsFromAppConfig(c);
        setPrefs(nextPrefs);
        setMapEnabled(c.weatherMapEnabled === true);
        if (!nextPrefs.enabled && nextPrefs.savedPlaces.length === 0) {
          setNeedsPlace(true);
          setForecast(null);
          return;
        }
        setNeedsPlace(false);
        const target =
          place ??
          viewPlace ??
          (nextPrefs.latitude != null &&
          nextPrefs.longitude != null &&
          nextPrefs.placeLabel
            ? {
                label: nextPrefs.placeLabel,
                latitude: nextPrefs.latitude,
                longitude: nextPrefs.longitude,
              }
            : nextPrefs.savedPlaces[0] ?? null);
        if (!target) {
          setNeedsPlace(true);
          setForecast(null);
          return;
        }
        const f = await weatherForecast(force, {
          latitude: target.latitude,
          longitude: target.longitude,
          placeLabel: target.label,
        });
        setForecast(f);
        setSelectedDay((prev) => prev ?? f.daily[0]?.date ?? null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        onError?.(msg);
      } finally {
        setLoading(false);
      }
    },
    [onError, viewPlace],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const alerts = useMemo(
    () => (forecast ? deriveWeatherAlerts(forecast) : []),
    [forecast],
  );

  const hourlyForDay = useMemo(() => {
    if (!forecast?.hourly?.length) return [];
    const day = selectedDay ?? forecast.daily[0]?.date ?? null;
    if (!day) return forecast.hourly.slice(0, 48);
    return forecast.hourly.filter((h) => h.time.startsWith(day)).slice(0, 24);
  }, [forecast, selectedDay]);

  const weekTempSpan = useMemo(() => {
    const days = forecast?.daily ?? [];
    if (!days.length) return { min: 0, span: 1 };
    const min = Math.min(...days.map((d) => d.tempMin));
    const max = Math.max(...days.map((d) => d.tempMax));
    return { min, span: Math.max(1, max - min) };
  }, [forecast]);

  const units = forecast?.units ?? prefs?.units ?? "celsius";
  const today = forecast?.daily[0];
  const dayLen = dayLengthLabel(today?.sunrise, today?.sunset);

  return (
    <div className="editor-pane tmn-pane weather-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">{t("weather.panelTitle")}</div>
        </div>
        <div className="editor-toolbar-right">
          <IconBtn
            icon={RefreshCw}
            title={t("weather.refresh")}
            disabled={loading || needsPlace}
            onClick={() => void load(true)}
          />
          <IconBtn
            icon={ArrowLeft}
            flipInRtl
            title={t("common.back")}
            onClick={onClose}
          />
        </div>
      </div>
      <div className="tmn-pane-body weather-panel-body">
        <p className="tmn-help muted">{t("weather.panelHelpRich")}</p>

        {prefs && prefs.savedPlaces.length > 0 ? (
          <div className="weather-place-switcher" role="tablist" aria-label={t("weather.savedPlaces")}>
            {prefs.savedPlaces.map((p) => {
              const active =
                (viewPlace ?? {
                  label: prefs.placeLabel,
                  latitude: prefs.latitude,
                  longitude: prefs.longitude,
                })?.label === p.label &&
                Math.abs((viewPlace?.latitude ?? prefs.latitude ?? 0) - p.latitude) < 0.0002;
              const isPrimary =
                prefs.placeLabel === p.label &&
                prefs.latitude != null &&
                Math.abs(prefs.latitude - p.latitude) < 0.0002;
              return (
                <button
                  key={`${p.label}-${p.latitude}`}
                  type="button"
                  role="tab"
                  aria-selected={Boolean(active)}
                  className={`btn btn-ghost weather-place-chip${active ? " active" : ""}`}
                  onClick={() => {
                    setViewPlace(p);
                    void load(false, p);
                  }}
                >
                  {p.label}
                  {isPrimary ? (
                    <span className="muted"> · {t("weather.primary")}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}

        {loading && !forecast ? (
          <div className="weather-skeleton muted" aria-busy>
            {t("weather.loading")}
          </div>
        ) : null}

        {needsPlace ? (
          <p className="tmn-help">{t("weather.briefPrompt")}</p>
        ) : null}

        {error && !forecast ? (
          <p className="tmn-help" role="alert">
            {error}
          </p>
        ) : null}

        {forecast ? (
          <>
            <section className="tmn-card weather-section" aria-labelledby="weather-now-title">
              <div className="tmn-section-title" id="weather-now-title">
                {t("weather.now")}
              </div>
              <div className="weather-now-row">
                <div className="weather-now-main">
                  <div className="weather-strip-temp">
                    {formatTemp(forecast.current.temperature, units)}
                  </div>
                  <div className="muted">
                    {t(weatherCondition(forecast.current.weatherCode).labelKey)}
                    {forecast.current.feelsLike != null
                      ? ` · ${t("weather.feelsLike", {
                          temp: formatTemp(forecast.current.feelsLike, units),
                        })}`
                      : ""}
                  </div>
                  <div className="weather-strip-place muted">{forecast.placeLabel}</div>
                </div>
                <dl className="weather-detail-grid">
                  <div>
                    <dt>{t("weather.humidity")}</dt>
                    <dd>
                      {forecast.current.humidity != null
                        ? `${Math.round(forecast.current.humidity)}%`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("weather.wind")}</dt>
                    <dd>
                      {forecast.current.windSpeed != null
                        ? `${formatWind(forecast.current.windSpeed, units)} ${windCompass(forecast.current.windDirection)}`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("weather.gusts")}</dt>
                    <dd>
                      {forecast.current.windGusts != null
                        ? formatWind(forecast.current.windGusts, units)
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("weather.pressure")}</dt>
                    <dd>
                      {forecast.current.pressure != null
                        ? formatPressure(forecast.current.pressure)
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("weather.visibility")}</dt>
                    <dd>
                      {forecast.current.visibility != null
                        ? formatVisibility(forecast.current.visibility, units)
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("weather.cloudCover")}</dt>
                    <dd>
                      {forecast.current.cloudCover != null
                        ? `${Math.round(forecast.current.cloudCover)}%`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("weather.uv")}</dt>
                    <dd>
                      {forecast.current.uvIndex != null
                        ? forecast.current.uvIndex.toFixed(1)
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("weather.dewPoint")}</dt>
                    <dd>
                      {forecast.current.dewPoint != null
                        ? formatTemp(forecast.current.dewPoint, units)
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("weather.sunrise")}</dt>
                    <dd>{formatClock(today?.sunrise, i18n.language)}</dd>
                  </div>
                  <div>
                    <dt>{t("weather.sunset")}</dt>
                    <dd>{formatClock(today?.sunset, i18n.language)}</dd>
                  </div>
                  <div>
                    <dt>{t("weather.dayLength")}</dt>
                    <dd>{dayLen ?? "—"}</dd>
                  </div>
                </dl>
              </div>
              <p className="tmn-help muted settings-mt-sm">
                {forecast.cached
                  ? t("weather.offlineCache", {
                      time: new Date(forecast.fetchedAtMs).toLocaleString(i18n.language),
                    })
                  : t("weather.updatedAt", {
                      time: new Date(forecast.fetchedAtMs).toLocaleString(i18n.language),
                    })}
              </p>
            </section>

            {alerts.length > 0 ? (
              <section className="tmn-card weather-section weather-alerts" aria-label={t("weather.alertsTitle")}>
                <div className="tmn-section-title">{t("weather.alertsTitle")}</div>
                <p className="tmn-help muted">{t("weather.alertsHelp")}</p>
                <ul>
                  {alerts.map((a) => (
                    <li key={a.id}>{t(a.key)}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            {forecast.minutely && forecast.minutely.some((m) => m.precipitation > 0) ? (
              <section className="tmn-card weather-section" aria-labelledby="weather-rain-title">
                <div className="tmn-section-title" id="weather-rain-title">
                  {t("weather.nextHour")}
                </div>
                <div className="weather-minutely" role="list">
                  {forecast.minutely.map((m) => (
                    <div key={m.time} className="weather-minutely-bar" role="listitem" title={formatClock(m.time, i18n.language)}>
                      <div
                        className="weather-minutely-fill"
                        style={{
                          height: `${Math.min(100, m.precipitation * (units === "fahrenheit" ? 200 : 12))}%`,
                        }}
                      />
                      <span className="visually-hidden">
                        {formatClock(m.time, i18n.language)}:{" "}
                        {formatPrecip(m.precipitation, units)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            <WeatherMap
              place={{
                label: forecast.placeLabel,
                latitude: forecast.latitude,
                longitude: forecast.longitude,
              }}
              others={(prefs?.savedPlaces ?? []).filter(
                (p) =>
                  Math.abs(p.latitude - forecast.latitude) > 0.01 ||
                  Math.abs(p.longitude - forecast.longitude) > 0.01,
              )}
              units={units}
              enabled={mapEnabled}
              onEnabledChange={setMapEnabled}
              onError={onError}
            />

            <div className="weather-split">
              <section className="tmn-card weather-section" aria-labelledby="weather-daily-title">
                <div className="tmn-section-title" id="weather-daily-title">
                  {t("weather.daily")}
                </div>
                <div className="weather-daily-scroll" tabIndex={0}>
                  <p className="tmn-help muted weather-range-legend">
                    {t("weather.rangeBarHelp")}
                  </p>
                  <table className="weather-hourly-table weather-daily-table">
                    <caption className="visually-hidden">{t("weather.daily")}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{t("weather.colDay")}</th>
                        <th scope="col">{t("weather.colCondition")}</th>
                        <th scope="col">{t("weather.colHighLow")}</th>
                        <th scope="col">{t("weather.colPrecip")}</th>
                        <th scope="col">{t("weather.colWind")}</th>
                      </tr>
                    </thead>
                    <tbody role="listbox" aria-label={t("weather.daily")}>
                      {forecast.daily.map((d) => {
                        const selected = d.date === selectedDay;
                        const left =
                          ((d.tempMin - weekTempSpan.min) / weekTempSpan.span) * 100;
                        const width = Math.max(
                          4,
                          ((d.tempMax - d.tempMin) / weekTempSpan.span) * 100,
                        );
                        return (
                          <tr
                            key={d.date}
                            role="option"
                            tabIndex={0}
                            aria-selected={selected}
                            className={selected ? "active" : undefined}
                            onClick={() => setSelectedDay(d.date)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedDay(d.date);
                              }
                            }}
                          >
                            <th scope="row">{formatWeekday(d.date, i18n.language)}</th>
                            <td className="muted">
                              {t(weatherCondition(d.weatherCode).labelKey)}
                            </td>
                            <td>
                              <div
                                className="weather-daily-range"
                                title={t("weather.rangeBarHelp")}
                                aria-hidden
                              >
                                <span
                                  className="weather-daily-range-bar"
                                  style={{
                                    width: `${width}%`,
                                    marginInlineStart: `${left}%`,
                                  }}
                                />
                              </div>
                              <span className="mono weather-daily-temps">
                                {formatTemp(d.tempMax, units)}
                                <span className="muted">
                                  {" "}
                                  / {formatTemp(d.tempMin, units)}
                                </span>
                              </span>
                            </td>
                            <td>
                              {d.precipProbability != null
                                ? `${Math.round(d.precipProbability)}%`
                                : "—"}
                              {d.precipSum != null && d.precipSum > 0
                                ? ` · ${formatPrecip(d.precipSum, units)}`
                                : ""}
                            </td>
                            <td>
                              {d.windMax != null ? formatWind(d.windMax, units) : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="tmn-card weather-section" aria-labelledby="weather-hourly-title">
                <div className="tmn-section-title" id="weather-hourly-title">
                  {t("weather.hourly")}
                  {selectedDay ? ` · ${selectedDay}` : ""}
                </div>
                <div className="weather-hourly-scroll" tabIndex={0}>
                  <table className="weather-hourly-table">
                    <caption className="visually-hidden">{t("weather.hourly")}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{t("weather.colTime")}</th>
                        <th scope="col">{t("weather.colTemp")}</th>
                        <th scope="col">{t("weather.colPrecip")}</th>
                        <th scope="col">{t("weather.colWind")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hourlyForDay.map((h) => (
                        <tr key={h.time} className={h.isDay === false ? "night" : undefined}>
                          <th scope="row">{formatClock(h.time, i18n.language)}</th>
                          <td>{formatTemp(h.temperature, units)}</td>
                          <td>
                            {h.precipProbability != null
                              ? `${Math.round(h.precipProbability)}%`
                              : "—"}
                            {h.precip != null && h.precip > 0
                              ? ` · ${formatPrecip(h.precip, units)}`
                              : ""}
                          </td>
                          <td>
                            {h.windSpeed != null ? formatWind(h.windSpeed, units) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            {forecast.airQuality ? (
              <section className="tmn-card weather-section" aria-labelledby="weather-aq-title">
                <div className="tmn-section-title" id="weather-aq-title">
                  {t("weather.airQuality")}
                </div>
                <dl className="weather-detail-grid">
                  <div>
                    <dt>{t("weather.aqiEu")}</dt>
                    <dd>
                      {forecast.airQuality.europeanAqi != null
                        ? Math.round(forecast.airQuality.europeanAqi)
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("weather.aqiUs")}</dt>
                    <dd>
                      {forecast.airQuality.usAqi != null
                        ? Math.round(forecast.airQuality.usAqi)
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>PM2.5</dt>
                    <dd>
                      {forecast.airQuality.pm25 != null
                        ? `${forecast.airQuality.pm25.toFixed(1)} µg/m³`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>PM10</dt>
                    <dd>
                      {forecast.airQuality.pm10 != null
                        ? `${forecast.airQuality.pm10.toFixed(1)} µg/m³`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>O₃</dt>
                    <dd>
                      {forecast.airQuality.ozone != null
                        ? `${forecast.airQuality.ozone.toFixed(1)} µg/m³`
                        : "—"}
                    </dd>
                  </div>
                </dl>
              </section>
            ) : null}
          </>
        ) : null}

        {(needsPlace || editPlace) && (
          <section className="tmn-card settings-mt-xl">
            <WeatherSettings
              onOk={(msg) => {
                onOk?.(msg);
                setEditPlace(false);
                setViewPlace(null);
                void load(true);
              }}
              onError={onError}
            />
          </section>
        )}
        {!needsPlace && !editPlace ? (
          <button
            type="button"
            className="btn settings-mt"
            onClick={() => setEditPlace(true)}
          >
            {t("weather.managePlaces")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
