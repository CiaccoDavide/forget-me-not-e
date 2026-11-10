/** Today + multi-day forecast strip for Brief / Weather panel (#100). */
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Sun,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { WeatherForecast } from "./api";
import { weatherCondition, type WeatherIconId } from "./wmo";

type Props = {
  forecast: WeatherForecast | null;
  loading?: boolean;
  error?: string | null;
  /** Quiet prompt when no city is set. */
  needsPlace?: boolean;
  onChooseCity?: () => void;
  onOpenPanel?: () => void;
  /** Compact = day chips only under a thinner today row. */
  compact?: boolean;
};

function Icon({ id, size = 22 }: { id: WeatherIconId; size?: number }) {
  const props = { size, strokeWidth: 1.6, "aria-hidden": true as const };
  switch (id) {
    case "clear":
      return <Sun {...props} />;
    case "mostlyClear":
      return <CloudSun {...props} />;
    case "fog":
      return <CloudFog {...props} />;
    case "drizzle":
    case "rain":
    case "showers":
      return <CloudRain {...props} />;
    case "snow":
    case "snowShowers":
      return <CloudSnow {...props} />;
    case "thunder":
    case "thunderHail":
      return <CloudLightning {...props} />;
    default:
      return <Cloud {...props} />;
  }
}

function formatTemp(n: number, units: string): string {
  const v = Math.round(n);
  return units === "fahrenheit" ? `${v}°F` : `${v}°C`;
}

function weekdayLabel(date: string, locale: string): string {
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString(locale, { weekday: "short" });
}

export function WeatherStrip({
  forecast,
  loading,
  error,
  needsPlace,
  onChooseCity,
  onOpenPanel,
  compact,
}: Props) {
  const { t, i18n } = useTranslation();

  if (loading && !forecast) {
    return (
      <div className="weather-strip weather-strip-muted" aria-busy>
        {t("weather.loading")}
      </div>
    );
  }

  if (needsPlace) {
    return (
      <div className="weather-strip weather-strip-muted">
        <span>{t("weather.briefPrompt")}</span>
        {onChooseCity ? (
          <button type="button" className="btn btn-ghost" onClick={onChooseCity}>
            {t("weather.chooseCity")}
          </button>
        ) : null}
      </div>
    );
  }

  if (error && !forecast) {
    return (
      <div className="weather-strip weather-strip-muted" role="alert">
        {error}
      </div>
    );
  }

  if (!forecast) return null;

  const current = weatherCondition(forecast.current.weatherCode);
  const days = forecast.daily.slice(0, 5);
  const body = (
    <>
      <div className={`weather-strip-today${compact ? " weather-strip-today-compact" : ""}`}>
        <div className="weather-strip-today-main">
          <Icon id={current.icon} size={compact ? 26 : 34} />
          <div>
            <div className="weather-strip-temp">
              {formatTemp(forecast.current.temperature, forecast.units)}
            </div>
            <div className="weather-strip-cond muted">{t(current.labelKey)}</div>
          </div>
        </div>
        <div className="weather-strip-place muted">{forecast.placeLabel}</div>
      </div>
      <div className="weather-strip-days" role="list">
        {days.map((day) => {
          const c = weatherCondition(day.weatherCode);
          return (
            <div key={day.date} className="weather-day-chip" role="listitem">
              <div className="weather-day-name">
                {weekdayLabel(day.date, i18n.language)}
              </div>
              <Icon id={c.icon} size={18} />
              <div className="weather-day-temps mono">
                <span>{formatTemp(day.tempMax, forecast.units)}</span>
                <span className="muted">{formatTemp(day.tempMin, forecast.units)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );

  if (onOpenPanel) {
    return (
      <button
        type="button"
        className="weather-strip weather-strip-button"
        onClick={onOpenPanel}
        aria-label={t("weather.openPanel")}
      >
        {body}
      </button>
    );
  }

  return <div className="weather-strip">{body}</div>;
}
