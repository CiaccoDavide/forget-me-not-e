/** Weather mainMode panel (#101). */
import { ArrowLeft, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAppConfig } from "../app/config";
import { IconBtn } from "../ui/IconBtn";
import {
  prefsFromAppConfig,
  weatherForecast,
  type WeatherForecast,
} from "./api";
import { WeatherSettings } from "./WeatherSettings";
import { WeatherStrip } from "./WeatherStrip";

type Props = {
  onClose: () => void;
  onError?: (message: string) => void;
  onOk?: (message: string) => void;
};

export function WeatherView({ onClose, onError, onOk }: Props) {
  const { t } = useTranslation();
  const [forecast, setForecast] = useState<WeatherForecast | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsPlace, setNeedsPlace] = useState(false);
  const [editPlace, setEditPlace] = useState(false);

  const load = useCallback(
    async (force: boolean) => {
      setLoading(true);
      setError(null);
      try {
        const c = await getAppConfig();
        const prefs = prefsFromAppConfig(c);
        if (!prefs.enabled) {
          setNeedsPlace(true);
          setForecast(null);
          return;
        }
        setNeedsPlace(false);
        const f = await weatherForecast(force);
        setForecast(f);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        onError?.(msg);
      } finally {
        setLoading(false);
      }
    },
    [onError],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  return (
    <div className="editor-pane sync-pane weather-pane">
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
      <div className="sync-body weather-panel-body">
        <p className="sync-help muted">{t("weather.panelHelp")}</p>
        <WeatherStrip
          forecast={forecast}
          loading={loading}
          error={error}
          needsPlace={needsPlace}
          onChooseCity={() => setEditPlace(true)}
        />
        {(needsPlace || editPlace) && (
          <section className="sync-card settings-mt-xl">
            <WeatherSettings
              onOk={(msg) => {
                onOk?.(msg);
                setEditPlace(false);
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
            {t("weather.changeCity")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
