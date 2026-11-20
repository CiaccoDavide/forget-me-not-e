/**
 * Phone-only AI settings (device app config):
 * - "Download models on Wi-Fi only" (default on, #186): model downloads on
 *   mobile data ask first (`downloadGuard.ts`).
 * - "Run long recipes only while charging" (default off, #187): heavy
 *   Assist recipes ask first on battery (`assist/powerGuard.ts`).
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAppConfig, setHeavyRecipesChargingOnly, setModelsWifiOnly } from "../config";
import { isMobilePlatform } from "../platform";

export function PhoneAiSettings() {
  const { t } = useTranslation();
  const mobile = isMobilePlatform();
  const [wifiOnly, setWifiOnly] = useState(true);
  const [chargingOnly, setChargingOnly] = useState(false);

  useEffect(() => {
    if (!mobile) return;
    void getAppConfig()
      .then((cfg) => {
        setWifiOnly(cfg.modelsWifiOnly !== false);
        setChargingOnly(cfg.heavyRecipesChargingOnly === true);
      })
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
      <label className="tmn-check tmn-mt">
        <input
          type="checkbox"
          checked={chargingOnly}
          onChange={(e) => {
            const next = e.target.checked;
            setChargingOnly(next);
            void setHeavyRecipesChargingOnly(next).catch(() => setChargingOnly(!next));
          }}
        />
        {t("settings.heavyRecipesChargingOnly")}
      </label>
      <p className="tmn-help muted">{t("settings.heavyRecipesChargingOnlyHelp")}</p>
    </section>
  );
}
