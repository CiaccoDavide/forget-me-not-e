/** WMO weather interpretation codes → stable keys for i18n / icons (#99). */

export type WeatherIconId =
  | "clear"
  | "mostlyClear"
  | "fog"
  | "drizzle"
  | "rain"
  | "snow"
  | "showers"
  | "snowShowers"
  | "thunder"
  | "thunderHail"
  | "unknown";

export type WeatherCondition = {
  code: number;
  icon: WeatherIconId;
  /** i18n key under `weather.condition.*` */
  labelKey: string;
};

const TABLE: { codes: number[]; icon: WeatherIconId; labelKey: string }[] = [
  { codes: [0], icon: "clear", labelKey: "weather.condition.clear" },
  { codes: [1, 2], icon: "mostlyClear", labelKey: "weather.condition.mostlyClear" },
  { codes: [3], icon: "mostlyClear", labelKey: "weather.condition.overcast" },
  { codes: [45, 48], icon: "fog", labelKey: "weather.condition.fog" },
  { codes: [51, 53, 55, 56, 57], icon: "drizzle", labelKey: "weather.condition.drizzle" },
  { codes: [61, 63, 65, 66, 67], icon: "rain", labelKey: "weather.condition.rain" },
  { codes: [71, 73, 75, 77], icon: "snow", labelKey: "weather.condition.snow" },
  { codes: [80, 81, 82], icon: "showers", labelKey: "weather.condition.showers" },
  { codes: [85, 86], icon: "snowShowers", labelKey: "weather.condition.snowShowers" },
  { codes: [95], icon: "thunder", labelKey: "weather.condition.thunder" },
  { codes: [96, 99], icon: "thunderHail", labelKey: "weather.condition.thunderHail" },
];

export function weatherCondition(code: number): WeatherCondition {
  const n = Number.isFinite(code) ? Math.trunc(code) : -1;
  for (const row of TABLE) {
    if (row.codes.includes(n)) {
      return { code: n, icon: row.icon, labelKey: row.labelKey };
    }
  }
  return { code: n, icon: "unknown", labelKey: "weather.condition.unknown" };
}
