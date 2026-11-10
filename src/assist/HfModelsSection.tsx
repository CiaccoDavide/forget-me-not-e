import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  assistDeleteModel,
  assistInstalledModels,
  assistSetPrefs,
  formatModelSize,
  hfDownloadGguf,
  hfListGgufs,
  hfSetToken,
  hfTokenStatus,
  type AssistStatus,
  type HfListing,
  type InstalledModel,
} from "./api";

type Props = {
  activeModel: string | null | undefined;
  /** Refresh status + catalog after a model was added, removed or chosen. */
  onChanged: (status?: AssistStatus) => void;
  onError: (message: string) => void;
  onOk: (message: string) => void;
  confirm: (message: string, opts?: { title?: string; confirmLabel?: string; danger?: boolean }) => Promise<boolean>;
};

/** Settings → Assist: add any GGUF from Hugging Face and manage installed models (#74). */
export function HfModelsSection({ activeModel, onChanged, onError, onOk, confirm }: Props) {
  const { t } = useTranslation();
  const [repo, setRepo] = useState("");
  const [listing, setListing] = useState<HfListing | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [installed, setInstalled] = useState<InstalledModel[]>([]);
  const [hasToken, setHasToken] = useState(false);
  const [tokenDraft, setTokenDraft] = useState("");

  const refreshInstalled = useCallback(() => {
    void assistInstalledModels().then(setInstalled).catch(() => setInstalled([]));
  }, []);
  useEffect(() => {
    refreshInstalled();
    void hfTokenStatus().then(setHasToken).catch(() => setHasToken(false));
  }, [refreshInstalled]);

  const err = (e: unknown) => onError(e instanceof Error ? e.message : String(e));

  const list = async () => {
    setBusy("list");
    setListing(null);
    try {
      setListing(await hfListGgufs(repo));
    } catch (e) {
      err(e);
    } finally {
      setBusy(null);
    }
  };

  const use = async (id: string) => {
    try {
      const s = await assistSetPrefs({ llamaModel: id, backend: "llama" });
      onChanged(s);
      onOk(t("assist.hfUsing", { model: id }));
    } catch (e) {
      err(e);
    }
  };

  return (
    <div className="hf-models">
      <div className="insight-chart-title">{t("assist.hfTitle")}</div>
      <p className="sync-help muted">{t("assist.hfHelp")}</p>
      <div className="sync-row" style={{ gap: "0.4rem", flexWrap: "wrap" }}>
        <input
          className="field"
          value={repo}
          onChange={(e) => setRepo(e.target.value)}
          placeholder="unsloth/Qwen3.5-9B-GGUF"
          aria-label={t("assist.hfRepo")}
          onKeyDown={(e) => {
            if (e.key === "Enter" && repo.trim()) void list();
          }}
        />
        <button type="button" className="btn" disabled={!repo.trim() || busy !== null} onClick={() => void list()}>
          {busy === "list" ? t("common.working") : t("assist.hfFind")}
        </button>
      </div>

      {listing && (
        <ul className="hf-model-list">
          {listing.models.map((m) => {
            const tooBig = listing.ramGb != null && listing.ramGb < m.minRamGb;
            return (
              <li key={m.id} className="hf-model-row">
                <span className="mono">{m.quant || m.id}</span>
                <span className="muted">
                  {formatModelSize(m.sizeBytes)}
                  {m.parts.length > 1 ? ` · ${t("assist.hfParts", { count: m.parts.length })}` : ""}
                  {tooBig ? ` · ${t("assist.needsRam", { gb: m.minRamGb })}` : ""}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy !== null}
                  onClick={() => {
                    setBusy(m.id);
                    void hfDownloadGguf(m)
                      .then(async (id) => {
                        refreshInstalled();
                        await use(id);
                      })
                      .catch(err)
                      .finally(() => setBusy(null));
                  }}
                >
                  {busy === m.id ? t("assist.installing") : t("assist.hfDownload")}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="sync-row" style={{ gap: "0.4rem", flexWrap: "wrap", marginTop: "0.5rem" }}>
        <span className="muted">{hasToken ? t("assist.hfTokenSaved") : t("assist.hfTokenNone")}</span>
        <input
          className="field"
          type="password"
          value={tokenDraft}
          onChange={(e) => setTokenDraft(e.target.value)}
          placeholder="hf_…"
          aria-label={t("assist.hfToken")}
        />
        <button
          type="button"
          className="btn btn-ghost"
          disabled={!tokenDraft.trim()}
          onClick={() =>
            void hfSetToken(tokenDraft)
              .then(() => {
                setTokenDraft("");
                setHasToken(true);
              })
              .catch(err)
          }
        >
          {t("common.save")}
        </button>
        {hasToken && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void hfSetToken(null).then(() => setHasToken(false)).catch(err)}
          >
            {t("assist.hfTokenRemove")}
          </button>
        )}
      </div>

      <div className="insight-chart-title" style={{ marginTop: "0.75rem" }}>
        {t("assist.installedTitle")}
      </div>
      {installed.length === 0 ? (
        <p className="sync-help muted">{t("assist.installedNone")}</p>
      ) : (
        <ul className="hf-model-list">
          {installed.map((m) => (
            <li key={m.id} className="hf-model-row">
              <span className="mono">{m.id}</span>
              <span className="muted">
                {formatModelSize(m.bytesOnDisk)}
                {m.source === "huggingface" ? " · Hugging Face" : ""}
                {m.id === activeModel ? ` · ${t("assist.inUse")}` : ""}
              </span>
              {m.id !== activeModel && (
                <button type="button" className="btn btn-ghost" onClick={() => void use(m.id)}>
                  {t("assist.use")}
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost btn-danger"
                onClick={() =>
                  void (async () => {
                    const ok = await confirm(t("assist.deleteModelConfirm", { model: m.id }), {
                      title: t("assist.installedTitle"),
                      confirmLabel: t("common.delete"),
                      danger: true,
                    });
                    if (!ok) return;
                    try {
                      await assistDeleteModel(m.id);
                      refreshInstalled();
                      onChanged();
                    } catch (e) {
                      err(e);
                    }
                  })()
                }
              >
                {t("common.delete")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
