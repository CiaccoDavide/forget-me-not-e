import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ArrowLeft } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { revealLabel, revealPath } from "../app/reveal";
import { IconBtn } from "../ui/IconBtn";
import { useDialog } from "../ui/useDialog";
import { getVaultPath } from "../vault/api";
import { noteManualSyncOk, type AutoSyncStatus } from "./autoSync";
import { isSyncOfflineError, syncOfflineMessage } from "./retry";
import {
  getSyncIgnoreExtras,
  githubCreateRepo,
  githubGetStatus,
  githubLogout,
  githubSetClientId,
  githubSetRemote,
  githubStartDeviceLogin,
  githubConflictState,
  githubSync,
  githubWaitDeviceLogin,
  setSyncIgnoreExtras,
  type GitHubStatus,
  type SyncOutcome,
} from "./api";
import { CloudFolderCard } from "./CloudFolderCard";
import { ConflictTimeline } from "./ConflictTimeline";
import {
  formatSyncConflictGuidance,
  isSyncConflictError,
} from "./conflict";

type Props = {
  onClose: () => void;
  autoSyncOnSave: boolean;
  onAutoSyncChange: (enabled: boolean) => void;
  autoSyncStatus: AutoSyncStatus;
  vaultPath?: string;
  onOpenNote?: (path: string) => void;
  /** When true (e.g. auto-sync navigated here), show conflict timeline immediately. */
  openConflictSession?: boolean;
};

export function SyncPanel({
  onClose,
  autoSyncOnSave,
  onAutoSyncChange,
  autoSyncStatus,
  vaultPath = "",
  onOpenNote,
  openConflictSession = false,
}: Props) {
  const { t } = useTranslation();
  const { confirm, dialog } = useDialog();
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [clientIdDraft, setClientIdDraft] = useState("");
  const [remoteDraft, setRemoteDraft] = useState("");
  const [repoName, setRepoName] = useState("");
  const [userCode, setUserCode] = useState<string | null>(null);
  const [verifyUri, setVerifyUri] = useState<string | null>(null);
  const [progress, setProgress] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);
  const [syncOutcome, setSyncOutcome] = useState<SyncOutcome | null>(null);
  const [ignoreDraft, setIgnoreDraft] = useState("");
  const [conflictActive, setConflictActive] = useState(openConflictSession);

  useEffect(() => {
    if (openConflictSession) setConflictActive(true);
  }, [openConflictSession]);

  useEffect(() => {
    void githubConflictState()
      .then((s) => {
        if (s.rebaseInProgress || s.paths.length > 0) setConflictActive(true);
      })
      .catch(() => {
        /* ignore — no conflict tooling available */
      });
  }, []);

  const refresh = useCallback(async () => {
    const s = await githubGetStatus();
    setStatus(s);
    setClientIdDraft(s.clientId ?? "");
    setRemoteDraft(s.remote ?? "");
    setRepoName((prev) => prev || s.vaultName || "");
  }, []);

  useEffect(() => {
    void refresh().catch((e) =>
      setError(e instanceof Error ? e.message : String(e)),
    );
  }, [refresh]);

  // Keep the "N changes waiting" line current as auto-sync succeeds or goes offline (#32).
  useEffect(() => {
    if (autoSyncStatus.kind === "ok" || autoSyncStatus.kind === "offline") {
      void refresh().catch(() => {});
    }
  }, [autoSyncStatus.kind, refresh]);

  useEffect(() => {
    void getSyncIgnoreExtras()
      .then(setIgnoreDraft)
      .catch(() => setIgnoreDraft(""));
  }, []);

  useEffect(() => {
    const unlisten = listen<string>("github-sync-progress", (event) => {
      setProgress((p) => [...p.slice(-20), event.payload]);
    });
    return () => {
      void unlisten.then((fn) => fn());
    };
  }, []);

  const saveClientId = async () => {
    setError(null);
    try {
      await githubSetClientId(clientIdDraft.trim());
      await refresh();
      setOkMsg(t("sync.clientIdSaved"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const startLogin = async () => {
    setError(null);
    setOkMsg(null);
    setBusy(true);
    setUserCode(null);
    try {
      const start = await githubStartDeviceLogin();
      setUserCode(start.userCode);
      setVerifyUri(start.verificationUri);
      try {
        await openUrl(start.verificationUri);
      } catch {
        // user can open manually
      }
      await githubWaitDeviceLogin(
        start.deviceCode,
        start.interval,
        start.expiresIn,
      );
      setUserCode(null);
      setVerifyUri(null);
      await refresh();
      setOkMsg(t("sync.signedIn"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setError(null);
    try {
      await githubLogout();
      await refresh();
      setOkMsg(t("sync.signedOut"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const setRemote = async () => {
    setError(null);
    try {
      await githubSetRemote(remoteDraft.trim());
      await refresh();
      setOkMsg(t("sync.remoteSaved"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const createRepo = async () => {
    setError(null);
    setBusy(true);
    try {
      const created = await githubCreateRepo(
        repoName.trim() || "forget-me-note",
        true,
      );
      setRemoteDraft(created.cloneUrl);
      await refresh();
      setOkMsg(t("sync.createdRepo", { name: created.fullName }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const conflictGuidance = (raw: string) =>
    formatSyncConflictGuidance(
      [
        t("sync.conflictGuidanceIntro"),
        "",
        t("sync.conflictGuidanceUsePanel"),
        "",
        t("sync.discardRebase"),
        "",
        "  git rebase --abort",
        "",
        t("sync.rebaseHint"),
      ],
      raw,
    );

  const handleSyncConflict = async (raw: string) => {
    setConflictActive(true);
    setError(conflictGuidance(raw));
    const openFolder = await confirm(t("sync.conflictRevealPrompt"), {
      title: t("sync.conflict"),
      confirmLabel: revealLabel(),
      cancelLabel: t("common.dismiss"),
    });
    if (!openFolder) return;
    try {
      const vault = await getVaultPath();
      if (vault) await revealPath(vault);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const syncNow = async () => {
    setError(null);
    setOkMsg(null);
    setSyncOutcome(null);
    setProgress([]);
    setBusy(true);
    try {
      const result = await githubSync();
      await refresh();
      setSyncOutcome(result);
      setOkMsg(result.message || t("sync.synced"));
      noteManualSyncOk();
    } catch (e) {
      const raw = e instanceof Error ? e.message : String(e);
      if (isSyncConflictError(raw)) {
        await handleSyncConflict(raw);
      } else if (isSyncOfflineError(raw)) {
        // Not an error: edits are committed locally and wait for the network (#32).
        await refresh();
        setOkMsg(syncOfflineMessage(raw));
      } else {
        setError(raw);
      }
    } finally {
      setBusy(false);
    }
  };

  const saveIgnores = async () => {
    setError(null);
    try {
      const next = await setSyncIgnoreExtras(ignoreDraft);
      setIgnoreDraft(next);
      setOkMsg(t("sync.ignoreSaved"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="editor-pane sync-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">{t("sync.githubSyncTitle")}</div>
          <span className="muted" style={{ fontSize: "0.8rem" }}>
            {status?.loggedIn
              ? t("sync.signedInAs", { login: status.login ?? "user" })
              : t("sync.notSignedIn")}
          </span>
        </div>
        <div className="editor-toolbar-right">
          <IconBtn
            icon={ArrowLeft} flipInRtl
            title={t("common.backToNotes")}
            onClick={onClose}
          />
        </div>
      </div>

      <div className="sync-body">
        {conflictActive && vaultPath ? (
          <ConflictTimeline
            vaultPath={vaultPath}
            onOpenNote={onOpenNote}
            onResolved={() => {
              setConflictActive(false);
              setOkMsg(t("sync.conflictCleared"));
              void refresh();
            }}
            onMessage={(msg) => {
              setError(null);
              setOkMsg(msg);
            }}
            onError={setError}
          />
        ) : null}

        <CloudFolderCard
          onOpenNote={onOpenNote}
          onMessage={(msg) => {
            setError(null);
            setOkMsg(msg);
          }}
          onError={setError}
        />

        <section className="sync-card">
          <div className="insight-chart-title">{t("common.sync")}</div>
          <div className="sync-meta muted mono" style={{ marginBottom: "0.55rem" }}>
            {status?.loggedIn
              ? status.login ?? t("sync.signedInMeta")
              : t("sync.notSignedInMeta")}
            {status?.remote ? ` · ${status.remote}` : ""}
            {status?.branch ? ` · ${status.branch}` : ""}
            {status?.dirty ? ` · ${t("sync.dirtyMeta")}` : ""}
          </div>
          {status?.ahead ? (
            <div className="sync-meta muted" style={{ marginBottom: "0.55rem" }}>
              {t("sync.waiting", { count: status.ahead })}
            </div>
          ) : null}
          {status?.statusError ? (
            <div className="sync-meta" role="alert" style={{ color: "var(--danger)", marginBottom: "0.55rem" }}>
              {t("sync.statusFailed", { error: status.statusError })}
            </div>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !status?.loggedIn}
            onClick={() => void syncNow()}
          >
            {busy ? (
              <>
                <span className="spinner spinner--inline">
                  <span className="spinner-ring" aria-hidden />
                </span>{" "}
                {t("common.working")}
              </>
            ) : (
              t("sync.syncNow")
            )}
          </button>
          {syncOutcome && (
            <div className="sync-outcome" role="status">
              <span className="sync-outcome-label">{t("sync.lastSync")}</span>
              <span className="sync-outcome-summary mono">
                {syncOutcome.message}
              </span>
            </div>
          )}
          {progress.length > 0 && (
            <div className="sync-log mono" aria-live="polite">
              {progress.map((line, i) => (
                <div key={`${i}-${line}`}>{line}</div>
              ))}
            </div>
          )}
          <label className="sync-check" style={{ marginTop: "0.75rem" }}>
            <input
              type="checkbox"
              checked={autoSyncOnSave}
              onChange={(e) => onAutoSyncChange(e.target.checked)}
            />
            {t("sync.autoSyncAfterSaves")}
          </label>
          {autoSyncStatus.kind === "syncing" && (
            <div className="muted" style={{ marginTop: "0.45rem", fontSize: "0.8rem" }}>
              {t("sync.syncing")}
            </div>
          )}
          {autoSyncStatus.kind === "ok" && (
            <div className="sync-ok" style={{ marginTop: "0.45rem" }}>
              {autoSyncStatus.message}
            </div>
          )}
          {autoSyncStatus.kind === "offline" && (
            <div className="muted" role="status" style={{ marginTop: "0.45rem", fontSize: "0.8rem" }}>
              {autoSyncStatus.message}{" "}
              {t("sync.offlineRetryAt", {
                time: new Date(autoSyncStatus.nextRetryAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
              })}
            </div>
          )}
          {autoSyncStatus.kind === "error" && (
            <div className="sync-error" style={{ marginTop: "0.45rem" }}>
              {autoSyncStatus.message}
            </div>
          )}
        </section>

        <details
          className="details-block"
          open={!(status?.loggedIn && status?.remote)}
        >
          <summary>{t("sync.connectionSetup")}</summary>
          <div className="details-block-body">
            <section>
              <div className="insight-chart-title">{t("sync.oauthClientId")}</div>
              <p className="sync-help muted">{t("sync.oauthHelp")}</p>
              <div className="sync-row">
                <input
                  className="field"
                  value={clientIdDraft}
                  onChange={(e) => setClientIdDraft(e.target.value)}
                  placeholder="Ov23…"
                  spellCheck={false}
                  aria-label={t("sync.oauthClientIdAria")}
                />
                <button
                  type="button"
                  className="btn"
                  onClick={() => void saveClientId()}
                >
                  {t("common.save")}
                </button>
              </div>
            </section>

            <section>
              <div className="insight-chart-title">{t("sync.account")}</div>
              {status?.loggedIn ? (
                <div className="sync-row">
                  <span>{status.login}</span>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => void logout()}
                  >
                    {t("sync.signOut")}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || !status?.clientIdSet}
                  onClick={() => void startLogin()}
                >
                  {t("sync.signInWithGitHub")}
                </button>
              )}
              {userCode && (
                <div className="sync-device">
                  <div>
                    {t("sync.enterCode")}{" "}
                    <span className="mono">{userCode}</span>
                  </div>
                  {verifyUri && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => void openUrl(verifyUri)}
                    >
                      {t("sync.openVerificationPage")}
                    </button>
                  )}
                  <div className="muted">{t("sync.waitingAuthorization")}</div>
                </div>
              )}
            </section>

            <section>
              <div className="insight-chart-title">{t("sync.remoteTitle")}</div>
              <div className="sync-meta muted mono">
                {status?.isRepo
                  ? t("sync.gitRepoReady")
                  : t("sync.willInitOnFirstSync")}
              </div>
              <div className="sync-row">
                <input
                  className="field"
                  value={remoteDraft}
                  onChange={(e) => setRemoteDraft(e.target.value)}
                  placeholder="https://github.com/you/vault.git"
                  spellCheck={false}
                  disabled={!status?.loggedIn}
                  aria-label={t("sync.remoteTitle")}
                />
                <button
                  type="button"
                  className="btn"
                  disabled={!status?.loggedIn}
                  onClick={() => void setRemote()}
                >
                  {t("sync.setRemote")}
                </button>
              </div>
              <div className="sync-row" style={{ marginTop: "0.55rem" }}>
                <input
                  className="field"
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  placeholder={t("sync.newRepoPlaceholder")}
                  disabled={!status?.loggedIn}
                  aria-label={t("sync.newRepoAria")}
                />
                <button
                  type="button"
                  className="btn"
                  disabled={busy || !status?.loggedIn}
                  onClick={() => void createRepo()}
                >
                  {t("sync.createPrivateRepo")}
                </button>
              </div>
            </section>

            <section>
              <div className="insight-chart-title">{t("sync.ignorePatternsTitle")}</div>
              <p className="sync-help muted">{t("sync.ignorePatternsHelp")}</p>
              <textarea
                className="field mono"
                rows={4}
                value={ignoreDraft}
                onChange={(e) => setIgnoreDraft(e.target.value)}
                spellCheck={false}
                placeholder={"*.tmp\nprivate/\n"}
                style={{ width: "100%", resize: "vertical" }}
                aria-label={t("sync.ignorePatternsAria")}
              />
              <button
                type="button"
                className="btn"
                style={{ marginTop: "0.55rem" }}
                onClick={() => void saveIgnores()}
              >
                {t("sync.saveIgnorePatterns")}
              </button>
            </section>
          </div>
        </details>

        <p className="sync-help muted" style={{ marginTop: "0.75rem" }}>
          {t("sync.conflictEscapeHelp")}
        </p>

        {okMsg && <div className="sync-ok">{okMsg}</div>}
        {error && <div className="sync-error">{error}</div>}
      </div>
      {dialog}
    </div>
  );
}
