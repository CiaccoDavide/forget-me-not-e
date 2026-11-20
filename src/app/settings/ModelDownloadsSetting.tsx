/**
 * Phones only (#186): "Download models on Wi-Fi only" (default on). With it
 * on, a model download on mobile data asks first (`downloadGuard.ts`).
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAppConfig, setModelsWifiOnly } from "../config";
import { isMobilePlatform } from "../platform";

export function ModelDownloadsSetting() {
  const { t } = useTranslation();
  const mobile = isMobilePlatform();
  const [wifiOnly, setWifiOnly] = useState(true);

  useEffect(() => {
    if (!mobile) return;
    void getAppConfig()
      .then((cfg) => setWifiOnly(cfg.modelsWifiOnly !== false))
      .catch(() => undefined);
  }, [mobile]);

  if (!mobile) return null;
  return (
    <section className="tmn-card settings-ai-section" data-settings-section="model-downloads">
      <label className="tmn-check">
        <input
          type="checkbox"
          checked={wifiOnly}
          onChange={(e) => {
            const next = e.target.checked;
            setWifiOnly(next);
            void setModelsWifiOnly(next).catch(() => setWifiOnly(!next));
          }}
        />
        {t("settings.modelsWifiOnly")}
      </label>
      <p className="tmn-help muted">{t("settings.modelsWifiOnlyHelp")}</p>
    </section>
  );
}
