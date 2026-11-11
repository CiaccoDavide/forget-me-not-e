import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { startQuitFlushListener } from "./app/flushOnQuit";
import { startLifecycleListeners } from "./app/lifecycle";
import { startPhoneBackListener } from "./app/phoneBack";
import { applyAppearance, getAppConfig } from "./app/config";
import { applyCustomCss } from "./app/customCss";
import {
  applyPlatformDataset,
  getFormFactor,
  loadCapabilities,
  startFormFactorListener,
} from "./app/platform";
import { ThemeSync, applyResolvedAppearance } from "./app/ThemeSync";
import { VaultGate } from "./app/VaultGate";
import { Workspace } from "./app/Workspace";
import { changeUiLocale } from "./i18n";
import { AmbientShader } from "./ui/AmbientShader";
import { closeVault, openVault } from "./vault/api";
import "./ui/fonts.css";
import "./ui/tokens.css";
import "./ui/shell.css";
import "./audio/audioCapture.css";

export default function App() {
  const [vaultPath, setVaultPath] = useState<string | null>(null);
  const [osReady, setOsReady] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        await applyPlatformDataset();
        await loadCapabilities();
      } catch {
        document.documentElement.dataset.os = "unknown";
        try {
          await loadCapabilities();
        } catch {
          /* desktop defaults */
        }
      }
      try {
        const cfg = await getAppConfig();
        applyAppearance({
          theme: cfg.theme,
          uiFont: cfg.uiFont,
          editorFont: cfg.editorFont,
          previewFont: cfg.previewFont,
          accentColor: cfg.accentColor,
          density: cfg.uiDensity,
        });
        // Phone shell forces comfortable density (#139).
        if (getFormFactor() === "phone") {
          document.documentElement.dataset.density = "comfortable";
        }
        applyResolvedAppearance({
          policy: cfg.themePolicy,
          theme: cfg.theme,
          themeLight: cfg.themeLight,
          themeDark: cfg.themeDark,
          scheduleLightAt: cfg.themeScheduleLightAt,
          scheduleDarkAt: cfg.themeScheduleDarkAt,
        });
        await applyCustomCss(cfg.customCssPath);
        await changeUiLocale(cfg.uiLocale);
      } catch {
        applyAppearance({ theme: "dark" });
      } finally {
        setOsReady(true);
      }
    })();
  }, []);

  useEffect(() => {
    // Backend asks us to flush saves before quitting (#40).
    let stop: (() => void) | undefined;
    let cancelled = false;
    void startQuitFlushListener().then((un) => {
      if (cancelled) un();
      else stop = un;
    });
    let stopBack: (() => void) | undefined;
    void startPhoneBackListener().then((un) => {
      if (cancelled) un();
      else stopBack = un;
    });
    const stopLife = startLifecycleListeners();
    const stopFf = startFormFactorListener();
    return () => {
      cancelled = true;
      stop?.();
      stopBack?.();
      stopLife();
      stopFf();
    };
  }, []);

  useEffect(() => {
    let stop: (() => void) | undefined;
    void listen<string>("ui-locale-changed", (ev) => {
      void changeUiLocale(ev.payload);
    }).then((un) => {
      stop = un;
    });
    return () => stop?.();
  }, []);

  if (!osReady) {
    return null;
  }

  const switchVault = async (nextPath: string) => {
    if (nextPath === vaultPath) return;
    setSwitchError(null);
    try {
      await closeVault();
      const opened = await openVault(nextPath);
      setVaultPath(opened);
    } catch (e) {
      setSwitchError(e instanceof Error ? e.message : String(e));
      setVaultPath(null);
    }
  };

  return (
    <div className="app-shell">
      <ThemeSync />
      <div className="titlebar-drag" data-tauri-drag-region />
      <AmbientShader />
      <div className="app-shell-content">
        {vaultPath ? (
          <Workspace
            vaultPath={vaultPath}
            onCloseVault={() => setVaultPath(null)}
            onSwitchVault={(path) => void switchVault(path)}
          />
        ) : (
          <VaultGate onOpened={setVaultPath} />
        )}
        {switchError && (
          <div
            className="vault-gate-error"
            style={{
              position: "fixed",
              bottom: "1rem",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 50,
            }}
          >
            {switchError}
          </div>
        )}
      </div>
    </div>
  );
}
