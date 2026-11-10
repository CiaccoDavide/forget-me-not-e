import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  PROVIDER_NAMES,
  cloudDownload,
  cloudResolveConflict,
  cloudStatus,
  type CloudConflict,
  type CloudResolution,
  type CloudStatus,
} from "./cloud";

type Props = {
  onOpenNote?: (path: string) => void;
  onMessage: (msg: string) => void;
  onError: (msg: string) => void;
};

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Cloud-folder mode (#31): provider, conflict copies, iCloud placeholders. */
export function CloudFolderCard({ onOpenNote, onMessage, onError }: Props) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<CloudStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    void cloudStatus()
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  useEffect(() => {
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  if (!status?.provider) return null;

  const resolve = async (c: CloudConflict, how: CloudResolution) => {
    setBusy(true);
    try {
      setStatus(await cloudResolveConflict(c.copy, c.original, how));
      onMessage(t("sync.cloudResolved"));
    } catch (e) {
      onError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    setBusy(true);
    try {
      await cloudDownload(status.placeholders);
      onMessage(t("sync.cloudDownloadStarted"));
    } catch (e) {
      onError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const fileLink = (path: string) =>
    path.toLowerCase().endsWith(".md") && onOpenNote ? (
      <button type="button" className="cloud-file-link mono" onClick={() => onOpenNote(path)}>
        {path}
      </button>
    ) : (
      <span className="mono">{path}</span>
    );

  return (
    <section className="sync-card">
      <div className="insight-chart-title">{t("sync.cloudTitle")}</div>
      <div className="sync-meta" style={{ marginBottom: "0.4rem" }}>
        {t("sync.cloudProvider", { provider: PROVIDER_NAMES[status.provider] })}
      </div>
      <p className="sync-help muted">{t("sync.cloudHelp")}</p>
      <p className="sync-help muted">
        {status.provider === "syncthing" ? t("sync.cloudSyncthingTip") : t("sync.cloudMetaTip")}
      </p>
      {status.gitInside && (
        <p className="sync-help" role="alert" style={{ color: "var(--danger)" }}>
          {t("sync.cloudGitWarning")}
        </p>
      )}

      {status.conflicts.length === 0 ? (
        <p className="sync-help muted">{t("sync.cloudNoConflicts")}</p>
      ) : (
        <ul className="hf-model-list" aria-busy={busy}>
          {status.conflicts.map((c) => (
            <li key={c.copy} className="hf-model-row" style={{ flexWrap: "wrap", gap: "0.4rem" }}>
              <div style={{ flex: "1 1 100%" }}>
                {fileLink(c.copy)}
                <div className="muted" style={{ fontSize: "0.8rem" }}>
                  {c.originalExists ? (
                    <>
                      {t("sync.cloudConflictOf")} {fileLink(c.original)}
                    </>
                  ) : (
                    t("sync.cloudOriginalMissing")
                  )}
                </div>
              </div>
              {c.originalExists && (
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void resolve(c, "keepOriginal")}>
                  {t("sync.cloudKeepOriginal")}
                </button>
              )}
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void resolve(c, "keepCopy")}>
                {t("sync.cloudKeepCopy")}
              </button>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void resolve(c, "keepBoth")}>
                {t("sync.cloudKeepBoth")}
              </button>
            </li>
          ))}
        </ul>
      )}

      {status.placeholders.length > 0 && (
        <div className="sync-row" style={{ gap: "0.5rem", marginTop: "0.5rem" }}>
          <span className="muted">{t("sync.cloudPlaceholders", { count: status.placeholders.length })}</span>
          <button type="button" className="btn" disabled={busy} onClick={() => void download()}>
            {t("sync.cloudDownload")}
          </button>
        </div>
      )}
    </section>
  );
}
