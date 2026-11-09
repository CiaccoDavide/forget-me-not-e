import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { getAppConfig } from "./app/config";
import { initI18n } from "./i18n";
import { ErrorBoundary } from "./ui/ErrorBoundary";

async function boot() {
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
