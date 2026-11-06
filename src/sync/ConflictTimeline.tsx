import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { absVaultPath } from "../app/reveal";
import { useDialog } from "../ui/useDialog";
import { localVault } from "../vault/api";
import {
  githubAddPath,
  githubConflictCheckout,
  githubConflictState,
  githubRebaseAbort,
  githubRebaseContinue,
  githubShowStage,
  type ConflictState,
} from "./api";
import {
  isMarkdownConflictPath,
  tryMergeNonOverlapping,
} from "./conflict";
import "./conflictTimeline.css";

type Props = {
  vaultPath: string;
  onOpenNote?: (path: string) => void;
  onResolved?: () => void;
  onMessage?: (msg: string) => void;
  onError?: (msg: string) => void;
};

export function ConflictTimeline({
  vaultPath,
  onOpenNote,
  onResolved,
  onMessage,
  onError,
}: Props) {
  const { t } = useTranslation();
  const { confirm, dialog } = useDialog();
  const [state, setState] = useState<ConflictState | null>(null);
  const [busy, setBusy] = useState(false);
  const [theirsPath, setTheirsPath] = useState<string | null>(null);
  const [theirsText, setTheirsText] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const next = await githubConflictState();
    setState(next);
    if (!next.rebaseInProgress && next.paths.length === 0) {
      onResolved?.();
    }
  }, [onResolved]);

  useEffect(() => {
    void refresh().catch((e) =>
      onError?.(e instanceof Error ? e.message : String(e)),
    );
  }, [refresh, onError]);

  const run = async (fn: () => Promise<void>, okMsg?: string) => {
    setBusy(true);
    try {
      await fn();
      if (okMsg) onMessage?.(okMsg);
      await refresh();
    } catch (e) {
      onError?.(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const copyPath = async (rel: string) => {
    const abs = absVaultPath(vaultPath, rel);
    try {
      await navigator.clipboard.writeText(abs);
      onMessage?.(t("sync.conflictPathCopied"));
    } catch {
      onError?.(t("sync.conflictCopyFailed"));
    }
  };

  const openBoth = async (rel: string) => {
    setBusy(true);
    try {
      onOpenNote?.(rel);
      try {
        const text = await githubShowStage(rel, 3);
        setTheirsPath(rel);
        setTheirsText(text);
      } catch {
        await copyPath(rel);
        onMessage?.(t("sync.conflictTheirsUnavailable"));
      }
    } finally {
      setBusy(false);
    }
  };

  const tryMerge = async (rel: string) => {
    if (!isMarkdownConflictPath(rel)) return;
    setBusy(true);
    try {
      const ours = await githubShowStage(rel, 2);
      const theirs = await githubShowStage(rel, 3);
      const merged = tryMergeNonOverlapping(ours, theirs);
      if (!merged) {
        onError?.(t("sync.conflictMergeUnavailable"));
        return;
      }
      const ok = await confirm(t("sync.conflictMergeConfirm", { path: rel }), {
        title: t("sync.conflictMerge"),
        confirmLabel: t("sync.conflictMerge"),
      });
      if (!ok) return;
      await localVault.writeNote(rel, merged);
      await githubAddPath(rel);
      onMessage?.(t("sync.conflictMerged", { path: rel }));
      await refresh();
    } catch (e) {
      onError?.(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!state) {
    return (
      <section className="sync-card conflict-timeline">
        {dialog}
        <div className="insight-chart-title">{t("sync.conflictTimeline")}</div>
        <p className="muted">{t("common.loading")}</p>
      </section>
    );
  }

  if (!state.rebaseInProgress && state.paths.length === 0) {
    return null;
  }

  return (
    <section className="sync-card conflict-timeline">
      {dialog}
      <div className="insight-chart-title">{t("sync.conflictTimeline")}</div>
      <p className="sync-help muted">{t("sync.conflictTimelineHelp")}</p>
      {state.rebaseInProgress && (
        <p className="muted" style={{ fontSize: "0.8rem" }}>
          {t("sync.conflictRebaseActive")}
        </p>
      )}

      {state.paths.length === 0 ? (
        <p className="muted">{t("sync.conflictNoPaths")}</p>
      ) : (
        <ul className="conflict-path-list">
          {state.paths.map((path) => (
            <li key={path} className="conflict-path-row">
              <code className="mono conflict-path">{path}</code>
              <div className="conflict-path-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => githubConflictCheckout(path, "ours"),
                      t("sync.conflictTookOurs", { path }),
                    )
                  }
                >
                  {t("sync.conflictOurs")}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => githubConflictCheckout(path, "theirs"),
                      t("sync.conflictTookTheirs", { path }),
                    )
                  }
                >
                  {t("sync.conflictTheirs")}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy || !onOpenNote}
                  onClick={() => onOpenNote?.(path)}
                >
                  {t("sync.conflictOpen")}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy}
                  onClick={() => void openBoth(path)}
                >
                  {t("sync.conflictOpenBoth")}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy}
                  onClick={() => void copyPath(path)}
                >
                  {t("sync.conflictCopyPath")}
                </button>
                {isMarkdownConflictPath(path) && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy}
                    onClick={() => void tryMerge(path)}
                  >
                    {t("sync.conflictMerge")}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {theirsPath && theirsText != null && (
        <div className="conflict-theirs-drawer">
          <div className="conflict-theirs-header">
            <span className="insight-chart-title">
              {t("sync.conflictTheirsPreview", { path: theirsPath })}
            </span>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setTheirsPath(null);
                setTheirsText(null);
              }}
            >
              {t("common.close")}
            </button>
          </div>
          <pre className="conflict-theirs-body mono">{theirsText}</pre>
        </div>
      )}

      <div className="conflict-footer">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => void refresh().catch((e) => onError?.(String(e)))}
        >
          {t("sync.conflictRefresh")}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || state.paths.length > 0}
          title={
            state.paths.length > 0
              ? t("sync.conflictContinueBlocked")
              : undefined
          }
          onClick={() =>
            void run(async () => {
              const msg = await githubRebaseContinue();
              onMessage?.(msg || t("sync.conflictContinueOk"));
            })
          }
        >
          {t("sync.conflictContinue")}
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() =>
            void (async () => {
              const ok = await confirm(t("sync.conflictAbortConfirm"), {
                title: t("sync.conflictAbort"),
                confirmLabel: t("sync.conflictAbort"),
              });
              if (!ok) return;
              await run(
                () => githubRebaseAbort(),
                t("sync.conflictAborted"),
              );
            })()
          }
        >
          {t("sync.conflictAbort")}
        </button>
      </div>
    </section>
  );
}
