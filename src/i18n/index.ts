import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import ar from "../../locales/ar.json";
import de from "../../locales/de.json";
import en from "../../locales/en.json";
import es from "../../locales/es.json";
import fr from "../../locales/fr.json";
import it from "../../locales/it.json";
import ja from "../../locales/ja.json";
import ko from "../../locales/ko.json";
import nl from "../../locales/nl.json";
import pl from "../../locales/pl.json";
import pt from "../../locales/pt.json";
import zhHans from "../../locales/zh-Hans.json";
import {
  isRtlLocale,
  normalizeUiLocale,
  type UiLocale,
} from "./locales";

export {
  intlLocale,
  isRtlLocale,
  normalizeUiLocale,
  UI_LOCALE_LABELS,
  UI_LOCALES,
  type UiLocale,
} from "./locales";

const resources = {
  en: { translation: en },
  it: { translation: it },
  es: { translation: es },
  fr: { translation: fr },
  de: { translation: de },
  pt: { translation: pt },
  nl: { translation: nl },
  pl: { translation: pl },
  ja: { translation: ja },
  "zh-Hans": { translation: zhHans },
  ko: { translation: ko },
  ar: { translation: ar },
};

let ready: Promise<typeof i18n> | null = null;

export function applyDocumentLocale(locale: UiLocale) {
  document.documentElement.lang = locale === "zh-Hans" ? "zh-Hans" : locale;
  document.documentElement.dir = isRtlLocale(locale) ? "rtl" : "ltr";
}

export function t(
  key: string,
  options?: Record<string, unknown>,
): string {
  return i18n.t(key, options);
}

export async function initI18n(locale?: string): Promise<typeof i18n> {
  if (!ready) {
    const initial = normalizeUiLocale(locale);
    ready = i18n.use(initReactI18next).init({
      resources,
      lng: initial,
      fallbackLng: "en",
      interpolation: { escapeValue: false },
      returnNull: false,
    }).then(() => {
      applyDocumentLocale(initial);
      return i18n;
    });
  }
  return ready;
}

export async function changeUiLocale(locale: string): Promise<UiLocale> {
  const next = normalizeUiLocale(locale);
  await initI18n(next);
  await i18n.changeLanguage(next);
  applyDocumentLocale(next);
  return next;
}

export default i18n;
