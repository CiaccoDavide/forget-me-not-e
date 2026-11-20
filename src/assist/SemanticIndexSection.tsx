import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ProgressBar } from "../ui/ProgressBar";
import { patchSettings } from "../vault/api";
import { formatModelSize } from "./api";
import {
  LOW_RAM_GB,
  onSemanticIndexProgress,
  semanticIndexCancel,
  semanticIndexClear,
  semanticIndexDeleteModel,
  semanticIndexDownload,
  semanticIndexStatus,
  semanticIndexSync,
  type SemanticIndexProgress,
  type SemanticIndexStatus,
} from "./semanticIndex";

type Props = {
  onError: (message: string) => void;
  confirm: (
    message: string,
    opts?: { title?: string; confirmLabel?: string; danger?: boolean },
  ) => Promise<boolean>;
};

/** Settings → Assist: opt-in semantic vault index (#110, ADR-0014). */
export function SemanticIndexSection({ onError, confirm }: Props) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<SemanticIndexStatus | null>(null);
  const [progress, setProgress] = useState<SemanticIndexProgress | null>(null);
  const [busy, setBusy] = useState(false);

  const err = useCallback(
    (e: unknown) => onError(e instanceof Error ? e.message : String(e)),
    [onError],
  );
  const refresh = useCallback(() => {
    void semanticIndexStatus().then(setStatus).catch(() => setStatus(null));
  }, []);

  useEffect(() => {
    refresh();
    let unlisten: (() => void) | undefined;
    void onSemanticIndexProgress((p) => {
      setProgress(p.phase === "idle" ? null : p);
      if (p.phase === "idle") refresh();
    }).then((u) => {
      unlisten = u;
    });
    return () => unlisten?.();
  }, [refresh]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
      setProgress(null);
      refresh();
    }
  };

  const toggle = (next: boolean) =>
    run(async () => {
      await patchSettings({ semanticIndex: next });
      if (next) await semanticIndexSync();
      else await semanticIndexClear();
    });

  if (!status) return null;
  const working = busy || status.building || progress !== null;
  const lowRam = status.ramGb != null && status.ramGb <= LOW_RAM_GB;

  let progressLabel: string | null = null;
  let ratio: number | null = null;
  if (progress?.phase === "download") {
    progressLabel = t("semanticIndex.downloading");
    ratio = progress.total ? progress.done / progress.total : null;
  } else if (progress?.phase === "index") {
    progressLabel = t("semanticIndex.indexing", {
      done: progress.done,
      total: progress.total,
    });
    ratio = progress.total ? progress.done / progress.total : null;
  }

  return (
    <div className="settings-mt-2xl" data-settings-section="semantic-index">
      <div className="tmn-section-title">{t("semanticIndex.title")}</div>
      <p className="tmn-help muted">{t("semanticIndex.help")}</p>
      <label className="assist-web-toggle tmn-inline-flex tmn-mt">
        <input
          type="checkbox"
          checked={status.enabled}
          disabled={working}
          onChange={(e) => void toggle(e.target.checked)}
        />
        {t("semanticIndex.enable")}
      </label>
      {status.enabled && (
        <>
          {lowRam && (
            <p className="tmn-help muted tmn-mt-1">
              {t("semanticIndex.lowRam", { gb: status.ramGb })}
            </p>
          )}
          {!status.sidecarReady && (
            <p className="tmn-help muted tmn-mt-1">{t("semanticIndex.needsLlama")}</p>
          )}
          {status.modelReady ? (
            <p className="tmn-help muted tmn-mt-1">
              {status.notes > 0
                ? t("semanticIndex.status", {
                    notes: status.notes,
                    chunks: status.chunks,
                  })
                : t("semanticIndex.notBuilt")}
            </p>
          ) : (
            <p className="tmn-help muted tmn-mt-1">
              {t("semanticIndex.modelMissing", {
                model: status.modelLabel,
                size: formatModelSize(status.sizeBytes),
              })}
            </p>
          )}
          {progressLabel && <ProgressBar label={progressLabel} ratio={ratio} />}
          <div className="tmn-form-row tmn-mt">
            {!status.modelReady && (
              <button
                type="button"
                className="btn"
                disabled={working}
                onClick={() =>
                  void run(async () => {
                    await semanticIndexDownload();
                    await semanticIndexSync();
                  })
                }
              >
                {t("semanticIndex.download", {
                  size: formatModelSize(status.sizeBytes),
                })}
              </button>
            )}
            {status.modelReady && status.sidecarReady && (
              <>
                <button
                  type="button"
                  className="btn"
                  disabled={working}
                  onClick={() => void run(semanticIndexSync)}
                >
                  {t("semanticIndex.updateNow")}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={working}
                  onClick={() =>
                    void run(async () => {
                      await semanticIndexClear();
                      await semanticIndexSync();
                    })
                  }
                >
                  {t("semanticIndex.rebuild")}
                </button>
              </>
            )}
            {working && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void semanticIndexCancel().catch(err)}
              >
                {t("semanticIndex.cancel")}
              </button>
            )}
          </div>
        </>
      )}
      {status.modelReady && !working && (
        <button
          type="button"
          className="btn btn-ghost tmn-mt"
          onClick={() =>
            void (async () => {
              const ok = await confirm(
                t("semanticIndex.deleteModelConfirm", {
                  size: formatModelSize(status.sizeBytes),
                }),
                { danger: true, confirmLabel: t("semanticIndex.deleteModel") },
              );
              if (ok) await run(semanticIndexDeleteModel);
            })()
          }
        >
          {t("semanticIndex.deleteModel")}
        </button>
      )}
    </div>
  );
}
