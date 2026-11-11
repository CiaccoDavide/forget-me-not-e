/* eslint-disable @typescript-eslint/no-explicit-any */
/** Settings tab panels extracted from SettingsPanel (#81). */
import type { AssistRecipe } from "../../assist";
import type { SttLanguage } from "../config";
import { HfModelsSection } from "../../assist/HfModelsSection";
import { ProfileSection } from "../../profile/ProfileSection";
import { ReadAloudSettings } from "../../tts/ReadAloudSettings";
import { ProgressBar } from "../../ui/ProgressBar";
import { STT_LANGUAGES, STT_WHISPER_SIZES } from "../config";
import { useSettingsCtx } from "./SettingsCtx";

export function AiTab() {
    const {
    assist, assistActionsEnabled, assistBusy, assistCatalog, assistCatalogEntries,
    assistPersistConversations, assistProgress, assistSetPrefs, assistStatus, builtinRecipes,
    cancelModelDownload, changeSttLanguage, changeSttWhisperSize, confirm, ensureAssistCactus,
    ensureAssistLlama, formatModelSize, hardware, newUserRecipeId, onAssistRecipesChange,
    parseRecipesImport, patchSettings, pickOpenPath, pickSavePath, readTextFile,
    recipesBusy, recipesDraft, saveUserRecipes, searching, sectionTabLabel,
    selectedRecipeId, setAssist, setAssistActionsEnabled, setAssistActionsEnabledState, setAssistBusy,
    setAssistCatalogEntries, setAssistPersistConversations, setAssistProgress, setError, setOkMsg,
    setRecipesBusy, setRecipesDraft, setSelectedRecipeId, show, sttBusy,
    sttLanguage, sttLanguageLabel, sttProgress, sttWhisperSize, t,
    writeTextFile,
  } = useSettingsCtx();
  return (
    <>
        {!searching &&
          (show("assist") ||
            show("dictation") ||
            show("readAloud") ||
            show("profile")) && (
          <p className="sync-help muted settings-ai-intro">
            {t("settings.aiTabIntro")}
          </p>
        )}

        {show("assist") && (
        <section className="sync-card settings-ai-section" data-settings-section="assist">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("assist")}
            </div>
          )}
          <div className="insight-chart-title">{t("assist.settingsTitle")}</div>
          <p className="sync-help muted">{t("assist.settingsHelp")}</p>
          <p className="sync-help muted">
            {assist?.cactusReady
              ? t("assist.cactusReady")
              : t("assist.cactusMissing")}
          </p>
          <p className="sync-help muted">
            {t("assist.backendBadge", {
              backend: assist?.backend ?? "cactus",
              model: (assist?.modelId ?? "LiquidAI/LFM2-VL-450M")
                .split("/")
                .pop(),
            })}
          </p>
          <label className="meta-field settings-block-mt">
            <span className="meta-label">{t("assist.catalogCactus")}</span>
            <select
              className="field"
              value={assist?.cactusModelId ?? "LiquidAI/LFM2-VL-450M"}
              disabled={assistBusy}
              onChange={(e) => {
                const modelId = e.target.value;
                setAssistBusy(true);
                setAssistProgress(null);
                setError(null);
                void (async () => {
                  try {
                    let s = await assistSetPrefs({
                      modelId,
                      backend: "cactus",
                    });
                    setAssist(s);
                    if (!s.cactusReady) {
                      s = await ensureAssistCactus();
                      setAssist(s);
                    }
                    setOkMsg(
                      s.cactusReady
                        ? t("assist.cactusReady")
                        : t("assist.cactusMissing"),
                    );
                  } catch (err) {
                    setError(
                      err instanceof Error ? err.message : String(err),
                    );
                  } finally {
                    setAssistBusy(false);
                    setAssistProgress(null);
                  }
                })();
              }}
            >
              {assistCatalogEntries
                .filter((e: any) => e.backend === "cactus")
                .map((e: any) => (
                  <option key={e.id} value={e.id} title={e.description}>
                    {e.label}
                  </option>
                ))}
            </select>
          </label>
          <p className="sync-help muted" style={{ marginTop: "0.35rem" }}>
            {t("assist.catalogHelp")}
          </p>
          <div className="sync-row settings-row-wrap">
            <button
              type="button"
              className="btn"
              disabled={assistBusy}
              onClick={() => {
                setAssistBusy(true);
                setAssistProgress(null);
                void ensureAssistCactus()
                  .then((s: any) => {
                    setAssist(s);
                    setOkMsg(
                      s.cactusReady
                        ? t("assist.cactusReady")
                        : t("assist.cactusMissing"),
                    );
                  })
                  .catch((e: any) =>
                    setError(e instanceof Error ? e.message : String(e)),
                  )
                  .finally(() => {
                    setAssistBusy(false);
                    setAssistProgress(null);
                  });
              }}
            >
              {assistBusy ? t("assist.installing") : t("assist.downloadModel")}
            </button>
            <label className="assist-web-toggle" style={{ marginInlineStart: "0.25rem" }}>
              <input
                type="checkbox"
                checked={assist?.webEnabled === true}
                onChange={(e) => {
                  const next = e.target.checked;
                  void assistSetPrefs({ webEnabled: next })
                    .then(setAssist)
                    .catch((err: any) =>
                      setError(err instanceof Error ? err.message : String(err)),
                    );
                }}
              />
              {t("assist.useWebDefault")}
            </label>
          </div>
          <label
            className="assist-web-toggle"
            style={{ display: "inline-flex", marginTop: "0.55rem" }}
          >
            <input
              type="checkbox"
              checked={assistPersistConversations}
              onChange={(e) => {
                const next = e.target.checked;
                setAssistPersistConversations(next);
                void patchSettings({ assistPersistConversations: next })
                  .catch((err: any) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            />
            {t("assist.persistConversations")}
          </label>
          <p className="sync-help muted" style={{ marginTop: "0.25rem" }}>
            {t("assist.persistConversationsHelp")}
          </p>
          <label
            className="assist-web-toggle"
            style={{ display: "inline-flex", marginTop: "0.55rem" }}
          >
            <input
              type="checkbox"
              checked={assistActionsEnabled}
              onChange={(e) => {
                const next = e.target.checked;
                setAssistActionsEnabledState(next);
                void setAssistActionsEnabled(next).catch((err: any) =>
                  setError(err instanceof Error ? err.message : String(err)),
                );
              }}
            />
            {t("assist.actionsEnabled")}
          </label>
          <p className="sync-help muted" style={{ marginTop: "0.25rem" }}>
            {t("assist.actionsEnabledHelp")}
          </p>
          <p className="sync-help muted settings-mt-sm">
            {t("settings.assistMemoryHelp")}
          </p>
          <div className="insight-chart-title settings-mt-2xl">
            {t("assist.recipes")}
          </div>
          <p className="sync-help muted">{t("assist.recipesHelp")}</p>
          <p className="sync-help muted">
            {t("assist.recipesBuiltin")}:{" "}
            {builtinRecipes(t)
              .map((r: any) => r.title)
              .join(" · ")}
          </p>
          <div className="template-list">
            {recipesDraft.length === 0 ? (
              <p className="sync-help muted">{t("assist.recipesEmpty")}</p>
            ) : (
              recipesDraft.map((recipe: any) => (
                <div key={recipe.id} className="template-list-row">
                  <button
                    type="button"
                    className={`btn btn-ghost${selectedRecipeId === recipe.id ? " btn-primary" : ""}`}
                    onClick={() => setSelectedRecipeId(recipe.id)}
                  >
                    {recipe.title}
                    <span className="muted" style={{ marginInlineStart: "0.35rem" }}>
                      {recipe.mode === "selection"
                        ? t("assist.recipeModeSelection")
                        : t("assist.recipeModeNote")}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    title={t("common.delete")}
                    onClick={() => {
                      const next = recipesDraft.filter((x: any) => x.id !== recipe.id);
                      setRecipesDraft(next);
                      if (selectedRecipeId === recipe.id) {
                        setSelectedRecipeId(next[0]?.id ?? null);
                      }
                    }}
                  >
                    {t("common.delete")}
                  </button>
                </div>
              ))
            )}
          </div>
          <div className="sync-row" style={{ flexWrap: "wrap", gap: "0.4rem", marginTop: "0.45rem" }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const id = newUserRecipeId();
                const entry: AssistRecipe = {
                  id,
                  title: t("assist.newRecipeName"),
                  prompt: "",
                  mode: "note",
                };
                setRecipesDraft((prev: any) => [...prev, entry]);
                setSelectedRecipeId(id);
              }}
            >
              {t("assist.addRecipe")}
            </button>
            <button
              type="button"
              className="btn"
              disabled={recipesBusy}
              onClick={() => {
                void (async () => {
                  setRecipesBusy(true);
                  setError(null);
                  try {
                    await saveUserRecipes(recipesDraft);
                    await onAssistRecipesChange?.();
                    setOkMsg(t("assist.recipesSaved"));
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  } finally {
                    setRecipesBusy(false);
                  }
                })();
              }}
            >
              {t("assist.saveRecipes")}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={recipesBusy}
              onClick={() => {
                void (async () => {
                  setError(null);
                  const dest = await pickSavePath({
                    title: t("assist.exportRecipes"),
                    defaultPath: "assist-recipes.json",
                    filters: [
                      { name: "JSON", extensions: ["json"] },
                    ],
                  });
                  if (!dest) return;
                  setRecipesBusy(true);
                  try {
                    await writeTextFile(
                      dest,
                      JSON.stringify(
                        { version: 1, recipes: recipesDraft },
                        null,
                        2,
                      ),
                    );
                    setOkMsg(t("assist.recipesExported"));
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  } finally {
                    setRecipesBusy(false);
                  }
                })();
              }}
            >
              {t("assist.exportRecipes")}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={recipesBusy}
              onClick={() => {
                void (async () => {
                  setError(null);
                  const picked = await pickOpenPath({
                    title: t("assist.importRecipes"),
                    multiple: false,
                    filters: [
                      { name: "JSON", extensions: ["json"] },
                    ],
                  });
                  if (!picked || typeof picked !== "string") return;
                  setRecipesBusy(true);
                  try {
                    const raw = await readTextFile(picked);
                    const imported = parseRecipesImport(JSON.parse(raw));
                    const byId = new Map<string, AssistRecipe>(
                      recipesDraft.map((r: any) => [r.id, r]),
                    );
                    for (const r of imported) byId.set(r.id, r);
                    const next = [...byId.values()];
                    setRecipesDraft(next);
                    setSelectedRecipeId(next[0]?.id ?? null);
                    await saveUserRecipes(next);
                    await onAssistRecipesChange?.();
                    setOkMsg(t("assist.recipesImported"));
                  } catch (err) {
                    setError(err instanceof Error ? err.message : String(err));
                  } finally {
                    setRecipesBusy(false);
                  }
                })();
              }}
            >
              {t("assist.importRecipes")}
            </button>
          </div>
          {(() => {
            const selected =
              recipesDraft.find((x: any) => x.id === selectedRecipeId) ??
              recipesDraft[0];
            if (!selected) return null;
            return (
              <div className="settings-mt-lg">
                <label className="field-label" htmlFor="recipe-title">
                  {t("assist.recipeTitle")}
                </label>
                <input
                  id="recipe-title"
                  className="field"
                  value={selected.title}
                  onChange={(e) => {
                    const title = e.target.value;
                    setRecipesDraft((prev: any) =>
                      prev.map((x: any) =>
                        x.id === selected.id ? { ...x, title } : x,
                      ),
                    );
                  }}
                  aria-label={t("assist.recipeTitle")}
                />
                <label
                  className="field-label settings-block-mt-sm"
                  htmlFor="recipe-mode"
                >
                  {t("assist.recipeMode")}
                </label>
                <select
                  id="recipe-mode"
                  className="field"
                  value={selected.mode}
                  onChange={(e) => {
                    const mode =
                      e.target.value === "selection" ? "selection" : "note";
                    setRecipesDraft((prev: any) =>
                      prev.map((x: any) =>
                        x.id === selected.id ? { ...x, mode } : x,
                      ),
                    );
                  }}
                  aria-label={t("assist.recipeMode")}
                >
                  <option value="note">{t("assist.recipeModeNote")}</option>
                  <option value="selection">
                    {t("assist.recipeModeSelection")}
                  </option>
                </select>
                <label
                  className="field-label settings-block-mt-sm"
                  htmlFor="recipe-prompt"
                >
                  {t("assist.recipePrompt")}
                </label>
                <textarea
                  id="recipe-prompt"
                  className="field mono"
                  rows={4}
                  value={selected.prompt}
                  onChange={(e) => {
                    const prompt = e.target.value;
                    setRecipesDraft((prev: any) =>
                      prev.map((x: any) =>
                        x.id === selected.id ? { ...x, prompt } : x,
                      ),
                    );
                  }}
                  spellCheck
                  style={{ width: "100%", resize: "vertical" }}
                  aria-label={t("assist.recipePrompt")}
                />
              </div>
            );
          })()}
          {assistProgress && (
            <div style={{ marginTop: "0.5rem" }}>
              <ProgressBar label={assistProgress} />
            </div>
          )}
          {/* llama.cpp is the primary engine now, no longer behind Advanced (#72). */}
          {assist && (
            <div className="settings-mt-md">
              <p className="sync-help muted">{t("assist.advancedHelp")}</p>
              {assist.llamaEnabled && (
                <>
                  <div
                    className="sync-row"
                    style={{ marginTop: "0.5rem", flexWrap: "wrap", gap: "0.4rem" }}
                  >
                    {(
                      [
                        ["cactus", "assist.backendCactus"],
                        ["llama", "assist.backendLlama"],
                      ] as const
                    ).map(([value, labelKey]) => (
                      <button
                        key={value}
                        type="button"
                        className={`btn ${assist.backend === value ? "btn-primary" : ""}`}
                        aria-pressed={assist.backend === value}
                        onClick={() => {
                          void assistSetPrefs({ backend: value })
                            .then(setAssist)
                            .catch((err: any) =>
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : String(err),
                              ),
                            );
                        }}
                      >
                        {t(labelKey)}
                      </button>
                    ))}
                  </div>
                  <label
                    className="meta-field settings-block-mt"
                  >
                    <span className="meta-label">{t("assist.catalogLlama")}</span>
                    <select
                      className="field"
                      value={assist.llamaModel ?? ""}
                      disabled={assistBusy}
                      onChange={(e) => {
                        const llamaModel = e.target.value;
                        setAssistBusy(true);
                        setAssistProgress(null);
                        setError(null);
                        void (async () => {
                          try {
                            let s = await assistSetPrefs({
                              llamaModel,
                              backend: "llama",
                              llamaEnabled: true,
                            });
                            setAssist(s);
                            if (!s.llamaReady) {
                              s = await ensureAssistLlama();
                              setAssist(s);
                            }
                            setOkMsg(
                              s.llamaReady
                                ? t("assist.llamaReady")
                                : t("assist.llamaMissing"),
                            );
                          } catch (err) {
                            setError(
                              err instanceof Error
                                ? err.message
                                : String(err),
                            );
                          } finally {
                            setAssistBusy(false);
                            setAssistProgress(null);
                          }
                        })();
                      }}
                    >
                      {assistCatalogEntries
                        .filter((e: any) => e.backend === "llama")
                        .map((e: any) => (
                          <option
                            key={e.id}
                            value={e.id}
                            title={`${e.description}${e.license ? ` · ${e.license}` : ""}`}
                          >
                            {[
                              e.label,
                              formatModelSize(e.sizeBytes),
                              e.recommended ? `★ ${t("assist.recommended")}` : "",
                              e.fits === false && e.minRamGb
                                ? t("assist.needsRam", { gb: e.minRamGb })
                                : "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </option>
                        ))}
                    </select>
                  </label>
                  {(() => {
                    const sel = assistCatalogEntries.find((e: any) => e.id === assist.llamaModel);
                    const rec = assistCatalogEntries.find((e: any) => e.id === hardware?.recommendedModel);
                    return (
                      <p className="sync-help muted" style={{ marginTop: "0.4rem" }}>
                        {sel?.license ? `${t("assist.modelLicense", { license: sel.license })} ` : ""}
                        {hardware?.ramGb && rec
                          ? t("assist.hardwareLine", { gb: hardware.ramGb, model: rec.label })
                          : ""}
                        {sel && sel.fits === false ? ` ${t("assist.tooBigWarning")}` : ""}
                      </p>
                    );
                  })()}
                  <p className="sync-help muted" style={{ marginTop: "0.4rem" }}>
                    {assist.llamaReady
                      ? t("assist.llamaReady")
                      : t("assist.llamaMissing")}
                  </p>
                  <HfModelsSection
                    activeModel={assist.llamaModel}
                    confirm={confirm}
                    onError={setError}
                    onOk={setOkMsg}
                    onChanged={(s) => {
                      if (s) setAssist(s);
                      else void assistStatus().then(setAssist).catch(() => {});
                      void assistCatalog()
                        .then(setAssistCatalogEntries)
                        .catch(() => {});
                    }}
                  />
                  <button
                    type="button"
                    className="btn"
                    disabled={assistBusy}
                    style={{ marginTop: "0.4rem" }}
                    onClick={() => {
                      setAssistBusy(true);
                      setAssistProgress(null);
                      void ensureAssistLlama()
                        .then((s: any) => {
                          setAssist(s);
                          setOkMsg(
                            s.llamaReady
                              ? t("assist.llamaReady")
                              : t("assist.llamaMissing"),
                          );
                        })
                        .catch((e: any) =>
                          setError(
                            e instanceof Error ? e.message : String(e),
                          ),
                        )
                        .finally(() => {
                          setAssistBusy(false);
                          setAssistProgress(null);
                        });
                    }}
                  >
                    {assistBusy
                      ? t("assist.installing")
                      : t("assist.downloadLlama")}
                  </button>
                  {assistBusy && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ marginTop: "0.4rem", marginInlineStart: "0.4rem" }}
                      onClick={() => void cancelModelDownload("assist-model")}
                    >
                      {t("common.cancelDownload")}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </section>
        )}

        {show("dictation") && (
        <section className="sync-card settings-ai-section" data-settings-section="dictation">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("dictation")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.dictation")}</div>
          <p className="sync-help muted">{t("settings.dictationHelp")}</p>
          <label className="meta-field settings-block-mt">
            <span className="meta-label">{t("settings.dictationLanguage")}</span>
            <select
              className="field"
              value={sttLanguage}
              disabled={sttBusy}
              onChange={(e) =>
                void changeSttLanguage(e.target.value as SttLanguage)
              }
            >
              {STT_LANGUAGES.map((value) => (
                <option key={value} value={value}>
                  {sttLanguageLabel(value, t("common.auto"))}
                </option>
              ))}
            </select>
          </label>
          <p className="meta-label settings-mt-md">
            {t("settings.dictationModelSize")}
          </p>
          <div className="sync-row settings-row-wrap">
            {STT_WHISPER_SIZES.map((value) => (
              <button
                key={value}
                type="button"
                className={`btn ${sttWhisperSize === value ? "btn-primary" : ""}`}
                aria-pressed={sttWhisperSize === value}
                disabled={sttBusy}
                onClick={() => void changeSttWhisperSize(value)}
              >
                {t(`settings.whisperSize.${value}`)}
              </button>
            ))}
            {sttBusy && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void cancelModelDownload("whisper-model")}
              >
                {t("common.cancelDownload")}
              </button>
            )}
          </div>
          {sttProgress && (
            <div style={{ marginTop: "0.5rem" }}>
              <ProgressBar label={sttProgress} />
            </div>
          )}
        </section>
        )}

        {show("readAloud") && (
        <section
          className="sync-card settings-ai-section"
          data-settings-section="readAloud"
          tabIndex={-1}
        >
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("readAloud")}
            </div>
          )}
          <div className="insight-chart-title">{t("settings.readAloud")}</div>
          <ReadAloudSettings />
        </section>
        )}

        {show("profile") && (
        <section className="sync-card settings-ai-secondary" data-settings-section="profile">
          {searching && (
            <div className="settings-section-tab">
              {sectionTabLabel("profile")}
            </div>
          )}
          <ProfileSection confirm={confirm} onError={setError} onOk={setOkMsg} />
        </section>
        )}

    </>
  );
}
