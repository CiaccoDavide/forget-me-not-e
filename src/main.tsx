import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { getAppConfig } from "./app/config";
import { initI18n } from "./i18n";
import { startAndroidInsets } from "./app/androidBridge";
import { ErrorBoundary } from "./ui/ErrorBoundary";

async function boot() {
  // Real system-bar insets from MainActivity (#189); no-op elsewhere.
  startAndroidInsets();
  // Read aloud media session: audio focus, notification, screen-off (#185).
  if (window.FmnAndroid) {
    void import("./tts/androidMedia").then((m) => m.startAndroidMediaSession());
  }
  let locale = "en";
  try {
    const cfg = await getAppConfig();
    locale = cfg.uiLocale;
  } catch {
    /* use default */
  }
  await initI18n(locale);

  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <ErrorBoundary area="app">
        <App />
      </ErrorBoundary>
    </React.StrictMode>,
  );
}

void boot();
