/* eslint-disable @typescript-eslint/no-explicit-any */
/** Settings tab panels extracted from SettingsPanel (#81). */
import { WikiPeekToggle } from "./WikiPeekToggle";
import type { CSSProperties } from "react";
import type { EditorFontId, PreviewFontId, UiFontId } from "../appearance";
import { THEME_PRESETS, UI_FONTS, EDITOR_FONTS, PREVIEW_FONTS } from "../appearance";
import { UI_LOCALES, UI_LOCALE_LABELS } from "../../i18n";
import { NewsSettings } from "../../news/NewsSettings";
import { WeatherSettings } from "../../weather/WeatherSettings";
import { useSettingsCtx } from "./SettingsCtx";

export function GeneralTab() {
    const {
    accentColor, accentDraft, applyAppearance, applyCustomCss, boardCompleteToDone,
    changeUiLanguage, customCssPath, debounceDraft, editorFont, editorSpellcheck,
    ensureNeedleRuntime, fontDraft, needle, needleAutoAllow, needleBusy,
    needleProgress, onSpellcheckChange, open, patchSettings, persistAppearance,
    previewFont, saveEditorPrefs, searching, sectionTabLabel, setAccentDraft,
    setBoardCompleteToDoneState, setCustomCssPath, setCustomCssPathState, setDebounceDraft, setEditorSpellcheck,
    setEditorSpellcheckState, setError, setFontDraft, setNeedle, setNeedleAutoAllow,
    setNeedleAutoAllowState, setNeedleBusy, setNeedleProgress, setOkMsg, setTabDraft,
    setUiDensity, setUiDensityState, show, t, tabDraft,
    theme, themePolicy, themeLight, themeDark, themeScheduleLightAt, themeScheduleDarkAt, setThemePolicyState, persistThemePolicy, uiDensity, uiFont, uiLocale, i18n,
  } = useSettingsCtx();
  return (
    <>
        {show("appearance") && (
        <section className="sync-card" data-settings-section="appearance">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("appearance")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.appearance")}</div>
          <p className="sync-help muted">{t("settings.appearanceHelp")}</p>
          <div className="theme-preset-grid" role="listbox" aria-label={t("settings.themePresets")}>
            {THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                role="option"
                aria-selected={theme === preset.id}
                aria-label={t(preset.labelKey)}
                title={t(preset.labelKey)}
                className={`theme-preset-chip${theme === preset.id ? " active" : ""}`}
                onClick={() =>
                  void persistAppearance({
                    theme: preset.id,
                    uiFont,
                    editorFont,
                    previewFont,
                    accentColor,
                  })
                }
              >
                <span
                  className="theme-preset-swatch"
                  style={
                    {
                      "--swatch-a": preset.swatch[0],
                      "--swatch-b": preset.swatch[1],
                    } as CSSProperties
                  }
                  aria-hidden
                />
                <span className="theme-preset-label">{t(preset.labelKey)}</span>
              </button>
            ))}
          </div>

          <div className="insight-chart-title settings-mt-xl">
            {t("settings.themePolicy")}
          </div>
          <p className="sync-help muted">{t("settings.themePolicyHelp")}</p>
          <div className="sync-row settings-row-wrap">
            {(["fixed", "system", "schedule"] as const).map((id) => (
              <button
                key={id}
                type="button"
                className={`btn ${themePolicy === id ? "btn-primary" : ""}`}
                aria-pressed={themePolicy === id}
                onClick={() => {
                  setThemePolicyState(id);
                  void persistThemePolicy({
                    policy: id,
                    themeLight,
                    themeDark,
                    scheduleLightAt: themeScheduleLightAt,
                    scheduleDarkAt: themeScheduleDarkAt,
                  });
                }}
              >
                {t(`settings.themePolicy_${id}`)}
              </button>
            ))}
          </div>
          {themePolicy !== "fixed" ? (
            <>
              <div className="sync-row settings-mt-lg" style={{ gap: "0.65rem", flexWrap: "wrap" }}>
                <label className="meta-field settings-flex-1">
                  <span className="meta-label">{t("settings.themeLight")}</span>
                  <select
                    className="field"
                    value={themeLight}
                    onChange={(e) => {
                      const next = e.target.value as typeof themeLight;
                      void persistThemePolicy({
                        policy: themePolicy,
                        themeLight: next,
                        themeDark,
                        scheduleLightAt: themeScheduleLightAt,
                        scheduleDarkAt: themeScheduleDarkAt,
                      });
                    }}
                  >
                    {THEME_PRESETS.filter((p) => p.mode === "light").map((p) => (
                      <option key={p.id} value={p.id}>{t(p.labelKey)}</option>
                    ))}
                  </select>
                </label>
                <label className="meta-field settings-flex-1">
                  <span className="meta-label">{t("settings.themeDark")}</span>
                  <select
                    className="field"
                    value={themeDark}
                    onChange={(e) => {
                      const next = e.target.value as typeof themeDark;
                      void persistThemePolicy({
                        policy: themePolicy,
                        themeLight,
                        themeDark: next,
                        scheduleLightAt: themeScheduleLightAt,
                        scheduleDarkAt: themeScheduleDarkAt,
                      });
                    }}
                  >
                    {THEME_PRESETS.filter((p) => p.mode === "dark").map((p) => (
                      <option key={p.id} value={p.id}>{t(p.labelKey)}</option>
                    ))}
                  </select>
                </label>
              </div>
              {themePolicy === "schedule" ? (
                <div className="sync-row settings-mt-lg" style={{ gap: "0.65rem", flexWrap: "wrap" }}>
                  <label className="meta-field settings-flex-1">
                    <span className="meta-label">{t("settings.themeScheduleLightAt")}</span>
                    <input
                      className="field mono"
                      value={themeScheduleLightAt}
                      onChange={(e) =>
                        void persistThemePolicy({
                          policy: themePolicy,
                          themeLight,
                          themeDark,
                          scheduleLightAt: e.target.value,
                          scheduleDarkAt: themeScheduleDarkAt,
                        })
                      }
                    />
                  </label>
                  <label className="meta-field settings-flex-1">
                    <span className="meta-label">{t("settings.themeScheduleDarkAt")}</span>
                    <input
                      className="field mono"
                      value={themeScheduleDarkAt}
                      onChange={(e) =>
                        void persistThemePolicy({
                          policy: themePolicy,
                          themeLight,
                          themeDark,
                          scheduleLightAt: themeScheduleLightAt,
                          scheduleDarkAt: e.target.value,
                        })
                      }
                    />
                  </label>
                </div>
              ) : null}
            </>
          ) : null}

          <div className="insight-chart-title settings-mt-xl">
            {t("settings.accentColor")}
          </div>
          <p className="sync-help muted">{t("settings.accentColorHelp")}</p>
          <div className="sync-row" style={{ flexWrap: "wrap", gap: "0.45rem" }}>
            <input
              type="color"
              className="settings-accent-swatch"
              value={accentDraft}
              aria-label={t("settings.accentColor")}
              onChange={(e) => {
                const hex = e.target.value;
                setAccentDraft(hex);
                void persistAppearance({
                  theme,
                  uiFont,
                  editorFont,
                  previewFont,
                  accentColor: hex,
                });
              }}
            />
            <input
              className="field mono"
              style={{ maxWidth: "7.5rem" }}
              value={accentDraft}
              spellCheck={false}
              onChange={(e) => setAccentDraft(e.target.value)}
              onBlur={() => {
                const next = accentDraft.trim();
                if (!next) return;
                void persistAppearance({
                  theme,
                  uiFont,
                  editorFont,
                  previewFont,
                  accentColor: next.startsWith("#") ? next : `#${next}`,
                });
              }}
              aria-label={t("settings.accentHex")}
            />
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!accentColor}
              onClick={() =>
                void persistAppearance({
                  theme,
                  uiFont,
                  editorFont,
                  previewFont,
                  accentColor: null,
                })
              }
            >
              {t("settings.accentReset")}
            </button>
          </div>

          <div className="insight-chart-title settings-mt-xl">
            {t("settings.fonts")}
          </div>
          <p className="sync-help muted">{t("settings.fontsHelp")}</p>
          <div className="sync-row" style={{ marginTop: "0.45rem", gap: "0.65rem" }}>
            <label className="meta-field settings-flex-1">
              <span className="meta-label">{t("settings.uiFont")}</span>
              <select
                className="field"
                value={uiFont}
                onChange={(e) =>
                  void persistAppearance({
                    theme,
                    uiFont: e.target.value as UiFontId,
                    editorFont,
                    previewFont,
                    accentColor,
                  })
                }
                aria-label={t("settings.uiFont")}
              >
                {UI_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {t(f.labelKey)}
                  </option>
                ))}
              </select>
            </label>
            <label className="meta-field settings-flex-1">
              <span className="meta-label">{t("settings.editorFont")}</span>
              <select
                className="field"
                value={editorFont}
                onChange={(e) =>
                  void persistAppearance({
                    theme,
                    uiFont,
                    editorFont: e.target.value as EditorFontId,
                    previewFont,
                    accentColor,
                  })
                }
                aria-label={t("settings.editorFont")}
              >
                {EDITOR_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {t(f.labelKey)}
                  </option>
                ))}
              </select>
            </label>
            <label className="meta-field settings-flex-1">
              <span className="meta-label">{t("settings.previewFont")}</span>
              <select
                className="field"
                value={previewFont}
                onChange={(e) =>
                  void persistAppearance({
                    theme,
                    uiFont,
                    editorFont,
                    previewFont: e.target.value as PreviewFontId,
                    accentColor,
                  })
                }
                aria-label={t("settings.previewFont")}
              >
                {PREVIEW_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {t(f.labelKey)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="insight-chart-title settings-mt-xl">
            {t("settings.density")}
          </div>
          <p className="sync-help muted">{t("settings.densityHelp")}</p>
          <div className="sync-row settings-row-wrap">
            {(
              [
                ["comfortable", "settings.densityComfortable"],
                ["compact", "settings.densityCompact"],
              ] as const
            ).map(([id, labelKey]) => (
              <button
                key={id}
                type="button"
                className={`btn ${uiDensity === id ? "btn-primary" : ""}`}
                aria-pressed={uiDensity === id}
                onClick={() => {
                  setUiDensityState(id);
                  applyAppearance({
                    theme,
                    uiFont,
                    editorFont,
                    previewFont,
                    accentColor,
                    density: id,
                  });
                  void setUiDensity(id)
                    .then(() => setOkMsg(t("settings.densitySaved")))
                    .catch((err: any) =>
                      setError(err instanceof Error ? err.message : String(err)),
                    );
                }}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>

          <div className="insight-chart-title settings-mt-xl">
            {t("settings.customCss")}
          </div>
          <p className="sync-help muted">{t("settings.customCssHelp")}</p>
          <div className="sync-row settings-row-wrap">
            <input
              className="field mono"
              style={{ flex: 1, minWidth: "12rem" }}
              value={customCssPath}
              onChange={(e) => setCustomCssPathState(e.target.value)}
              placeholder="/path/to/theme.css"
              spellCheck={false}
            />
            <button
              type="button"
              className="btn"
              onClick={() => {
                void (async () => {
                  const picked = await open({
                    multiple: false,
                    filters: [{ name: "CSS", extensions: ["css"] }],
                  });
                  if (!picked || Array.isArray(picked)) return;
                  setCustomCssPathState(picked);
                })();
              }}
            >
              {t("settings.customCssPick")}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const path = customCssPath.trim() || null;
                void setCustomCssPath(path)
                  .then(() => applyCustomCss(path))
                  .then(() => setOkMsg(t("settings.customCssSaved")))
                  .catch((err: any) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            >
              {t("common.save")}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setCustomCssPathState("");
                void setCustomCssPath(null)
                  .then(() => applyCustomCss(null))
                  .then(() => setOkMsg(t("settings.customCssCleared")))
                  .catch((err: any) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            >
              {t("settings.customCssClear")}
            </button>
          </div>
        </section>
        )}

        {show("language") && (
        <section className="sync-card" data-settings-section="language">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("language")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.language")}</div>
          <p className="sync-help muted">{t("settings.languageHelp")}</p>
          <div className="sync-row settings-row-wrap">
            {UI_LOCALES.map((code) => (
              <button
                key={code}
                type="button"
                className={`btn ${
                  (uiLocale === code || i18n.language === code) ? "btn-primary" : ""
                }`}
                aria-pressed={uiLocale === code}
                onClick={() => void changeUiLanguage(code)}
              >
                {UI_LOCALE_LABELS[code]}
              </button>
            ))}
          </div>
        </section>
        )}

        {show("onboarding") && (
        <section className="sync-card" data-settings-section="onboarding">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("onboarding")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.showGettingStarted")}</div>
          <p className="sync-help muted">{t("settings.showGettingStartedHelp")}</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              void patchSettings({ onboardingDismissed: false })
                .then(() => {
                  window.dispatchEvent(new Event("tmn-onboarding-prefs"));
                  setOkMsg(t("settings.showGettingStartedDone"));
                })
                .catch((err: any) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
            }}
          >
            {t("settings.showGettingStarted")}
          </button>
        </section>
        )}

        {show("weather") && (
        <section className="sync-card" data-settings-section="weather">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("weather")}
            </div>
          )}
          <WeatherSettings onOk={setOkMsg} onError={setError} />
        </section>
        )}

        {show("news") && (
        <section className="sync-card" data-settings-section="news">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("news")}
            </div>
          )}
          <NewsSettings onOk={setOkMsg} onError={setError} />
        </section>
        )}

        {show("commands") && (
        <section className="sync-card" data-settings-section="commands">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("commands")}
            </div>
          )}
          <div className="insight-chart-title">{t("commands.settingsTitle")}</div>
          <p className="sync-help muted">{t("commands.settingsHelp")}</p>
          <p className="sync-help muted">
            {needle?.ready
              ? t("commands.runtimeReady")
              : t("commands.runtimeMissing")}
          </p>
          <div className="sync-row">
            <button
              type="button"
              className="btn"
              disabled={needleBusy}
              onClick={() => {
                setNeedleBusy(true);
                setNeedleProgress(null);
                void ensureNeedleRuntime()
                  .then((s: any) => {
                    setNeedle(s);
                    setOkMsg(
                      s.ready
                        ? t("commands.runtimeReady")
                        : t("commands.runtimeMissing"),
                    );
                  })
                  .catch((e: any) =>
                    setError(e instanceof Error ? e.message : String(e)),
                  )
                  .finally(() => {
                    setNeedleBusy(false);
                    setNeedleProgress(null);
                  });
              }}
            >
              {needleBusy
                ? t("commands.installing")
                : t("commands.downloadRuntime")}
            </button>
          </div>
          {needleProgress && (
            <p className="sync-help muted" style={{ marginTop: "0.5rem" }}>
              {needleProgress}
            </p>
          )}
          <label className="sync-check settings-mt-lg">
            <input
              type="checkbox"
              checked={needleAutoAllow}
              onChange={(e) => {
                const on = e.target.checked;
                setNeedleAutoAllowState(on);
                void setNeedleAutoAllow(on).catch((err: any) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }}
            />
            <span>
              {t("commands.autoAllow")}
              <span className="muted" style={{ display: "block", marginTop: "0.2rem" }}>
                {t("commands.autoAllowHelp")}
              </span>
            </span>
          </label>
        </section>
        )}

        {show("board") && (
        <section className="sync-card" data-settings-section="board">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("board")}
            </div>
          )}
          <div className="insight-chart-title">{t("board.settingsTitle")}</div>
          <p className="sync-help muted">{t("board.settingsHelp")}</p>
          <label className="sync-check">
            <input
              type="checkbox"
              checked={boardCompleteToDone}
              onChange={(e) => {
                const on = e.target.checked;
                setBoardCompleteToDoneState(on);
                void patchSettings({ boardCompleteToDone: on })
                  .catch((err: any) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            />
            <span>
              {t("board.completeToDone")}
              <span className="muted" style={{ display: "block", marginTop: "0.2rem" }}>
                {t("board.completeToDoneHelp")}
              </span>
            </span>
          </label>
        </section>
        )}

        {show("editor") && (
        <section className="sync-card" data-settings-section="editor">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("editor")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.editor")}</div>
          <p className="sync-help muted">{t("settings.editorHelp")}</p>
          <div className="sync-row settings-mt-md">
            <label className="meta-field settings-flex-1">
              <span className="meta-label">{t("settings.fontSize")}</span>
              <input
                className="field"
                type="number"
                min={11}
                max={22}
                step={0.5}
                value={fontDraft}
                onChange={(e) => setFontDraft(e.target.value)}
              />
            </label>
            <label className="meta-field settings-flex-1">
              <span className="meta-label">{t("settings.tabWidth")}</span>
              <input
                className="field"
                type="number"
                min={2}
                max={8}
                step={1}
                value={tabDraft}
                onChange={(e) => setTabDraft(e.target.value)}
              />
            </label>
            <label className="meta-field settings-flex-1">
              <span className="meta-label">{t("settings.saveDebounce")}</span>
              <input
                className="field"
                type="number"
                min={150}
                max={5000}
                step={50}
                value={debounceDraft}
                onChange={(e) => setDebounceDraft(e.target.value)}
              />
            </label>
          </div>
          <button
            type="button"
            className="btn settings-mt"
            onClick={() => void saveEditorPrefs()}
          >
            {t("settings.saveEditorPrefs")}
          </button>
          <label className="sync-check settings-mt-lg">
            <input
              type="checkbox"
              checked={editorSpellcheck}
              onChange={(e) => {
                const enabled = e.target.checked;
                setEditorSpellcheckState(enabled);
                void setEditorSpellcheck(enabled)
                  .then(() => {
                    onSpellcheckChange?.(enabled);
                    setOkMsg(
                      enabled
                        ? t("settings.spellcheckOn")
                        : t("settings.spellcheckOff"),
                    );
                  })
                  .catch((err: any) => {
                    setEditorSpellcheckState(!enabled);
                    setError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
              }}
            />
            {t("settings.spellcheck")}
          </label>
          <WikiPeekToggle onError={setError} />
        </section>
        )}

    </>
  );
}
