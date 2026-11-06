export const UI_LOCALES = [
  "en",
  "it",
  "es",
  "fr",
  "de",
  "pt",
  "nl",
  "pl",
  "ja",
  "zh-Hans",
  "ko",
  "ar",
] as const;

export type UiLocale = (typeof UI_LOCALES)[number];

/** Native endonym for the Settings language switcher. */
export const UI_LOCALE_LABELS: Record<UiLocale, string> = {
  en: "English",
  it: "Italiano",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  pt: "Português",
  nl: "Nederlands",
  pl: "Polski",
  ja: "日本語",
  "zh-Hans": "简体中文",
  ko: "한국어",
  ar: "العربية",
};

export function normalizeUiLocale(
  value: string | null | undefined,
): UiLocale {
  const v = value?.trim();
  if (!v) return "en";
  if ((UI_LOCALES as readonly string[]).includes(v)) return v as UiLocale;
  const lower = v.toLowerCase();
  if (lower === "zh" || lower === "zh-cn" || lower === "zh-hans") return "zh-Hans";
  if (lower.startsWith("pt")) return "pt";
  if (lower.startsWith("zh")) return "zh-Hans";
  const base = lower.split("-")[0] ?? lower;
  const hit = UI_LOCALES.find((l) => l.toLowerCase() === base);
  return hit ?? "en";
}

export function isRtlLocale(locale: UiLocale): boolean {
  return locale === "ar";
}

/** BCP 47 tag for Intl APIs. */
export function intlLocale(locale: UiLocale): string {
  return locale === "zh-Hans" ? "zh-CN" : locale;
}
