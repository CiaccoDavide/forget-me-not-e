import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ArrowLeft } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { revealLabel, revealPath } from "../app/reveal";
import { IconBtn } from "../ui/IconBtn";
import { useDialog } from "../ui/useDialog";
import { getVaultPath } from "../vault/api";
import type { AutoSyncStatus } from "./autoSync";
import {
  getSyncIgnoreExtras,
  githubCreateRepo,
  githubGetStatus,
  githubLogout,
  githubSetClientId,
  githubSetRemote,
  githubStartDeviceLogin,
  githubSync,
  githubWaitDeviceLogin,
  setSyncIgnoreExtras,
  type GitHubStatus,
  type SyncOutcome,
} from "./api";
import { isSyncConflictError, syncConflictGuidance } from "./conflict";

type Props = {
  onClose: () => void;
  autoSyncOnSave: boolean;
  onAutoSyncChange: (enabled: boolean) => void;
  autoSyncStatus: AutoSyncStatus;
};

export function SyncPanel({
  onClose,
  autoSyncOnSave,
  onAutoSyncChange,
  autoSyncStatus,
}: Props) {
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
      setOkMsg("Client ID saved");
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
      setOkMsg("Signed in to GitHub");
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
      setOkMsg("Signed out");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const setRemote = async () => {
    setError(null);
    try {
      await githubSetRemote(remoteDraft.trim());
      await refresh();
      setOkMsg("Remote saved");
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
      setOkMsg(`Created ${created.fullName}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleSyncConflict = async (raw: string) => {
    const guidance = syncConflictGuidance(raw);
    setError(guidance);
    const openFolder = await confirm(guidance, {
      title: "Sync conflict",
      confirmLabel: revealLabel(),
      cancelLabel: "Dismiss",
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
      setOkMsg(result.message || "Synced");
    } catch (e) {
      const raw = e instanceof Error ? e.message : String(e);
      if (isSyncConflictError(raw)) {
        await handleSyncConflict(raw);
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
      setOkMsg("Ignore patterns saved");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="editor-pane sync-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">GitHub sync</div>
          <span className="muted" style={{ fontSize: "0.8rem" }}>
            {status?.loggedIn
              ? `Signed in as ${status.login ?? "user"}`
              : "Not signed in"}
          </span>
        </div>
        <div className="editor-toolbar-right">
          <IconBtn
            icon={ArrowLeft}
            title="Back to notes"
            onClick={onClose}
          />
        </div>
      </div>

      <div className="sync-body">
        <section className="sync-card">
          <div className="insight-chart-title">Sync</div>
          <div className="sync-meta muted mono" style={{ marginBottom: "0.55rem" }}>
            {status?.loggedIn ? status.login ?? "signed in" : "not signed in"}
            {status?.remote ? ` · ${status.remote}` : ""}
            {status?.branch ? ` · ${status.branch}` : ""}
            {status?.dirty ? " · dirty" : ""}
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !status?.loggedIn}
            onClick={() => void syncNow()}
          >
            {busy ? "Working…" : "Sync now"}
          </button>
          {syncOutcome && (
            <div className="sync-outcome" role="status">
              <span className="sync-outcome-label">Last sync</span>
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
            Auto-sync after saves (~3s idle)
          </label>
          {autoSyncStatus.kind === "syncing" && (
            <div className="muted" style={{ marginTop: "0.45rem", fontSize: "0.8rem" }}>
              Syncing…
            </div>
          )}
          {autoSyncStatus.kind === "ok" && (
            <div className="sync-ok" style={{ marginTop: "0.45rem" }}>
              {autoSyncStatus.message}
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
          <summary>Connection setup</summary>
          <div className="details-block-body">
            <section>
              <div className="insight-chart-title">OAuth Client ID</div>
              <p className="sync-help muted">
                GitHub OAuth App with Device Flow. Git on PATH required.
              </p>
              <div className="sync-row">
                <input
                  className="field"
                  value={clientIdDraft}
                  onChange={(e) => setClientIdDraft(e.target.value)}
                  placeholder="Ov23…"
                  spellCheck={false}
                  aria-label="GitHub OAuth Client ID"
                />
                <button
                  type="button"
                  className="btn"
                  onClick={() => void saveClientId()}
                >
                  Save
                </button>
              </div>
            </section>

            <section>
              <div className="insight-chart-title">Account</div>
              {status?.loggedIn ? (
                <div className="sync-row">
                  <span>{status.login}</span>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => void logout()}
                  >
                    Sign out
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || !status?.clientIdSet}
                  onClick={() => void startLogin()}
                >
                  Sign in with GitHub
                </button>
              )}
              {userCode && (
                <div className="sync-device">
                  <div>
                    Enter code <span className="mono">{userCode}</span>
                  </div>
                  {verifyUri && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => void openUrl(verifyUri)}
                    >
                      Open verification page
                    </button>
                  )}
                  <div className="muted">Waiting for authorization…</div>
                </div>
              )}
            </section>

            <section>
              <div className="insight-chart-title">Remote</div>
              <div className="sync-meta muted mono">
                {status?.isRepo
                  ? "git repo ready"
                  : "will init on first sync/link"}
              </div>
              <div className="sync-row">
                <input
                  className="field"
                  value={remoteDraft}
                  onChange={(e) => setRemoteDraft(e.target.value)}
                  placeholder="https://github.com/you/vault.git"
                  spellCheck={false}
                  disabled={!status?.loggedIn}
                  aria-label="Git remote URL"
                />
                <button
                  type="button"
                  className="btn"
                  disabled={!status?.loggedIn}
                  onClick={() => void setRemote()}
                >
                  Set remote
                </button>
              </div>
              <div className="sync-row" style={{ marginTop: "0.55rem" }}>
                <input
                  className="field"
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  placeholder="new-repo-name"
                  disabled={!status?.loggedIn}
                  aria-label="New repository name"
                />
                <button
                  type="button"
                  className="btn"
                  disabled={busy || !status?.loggedIn}
                  onClick={() => void createRepo()}
                >
                  Create private repo
                </button>
              </div>
            </section>

            <section>
              <div className="insight-chart-title">Ignore patterns</div>
              <p className="sync-help muted">
                Extra <span className="mono">.gitignore</span> lines beyond{" "}
                <span className="mono">.forgetmenote/</span>.
              </p>
              <textarea
                className="field mono"
                rows={4}
                value={ignoreDraft}
                onChange={(e) => setIgnoreDraft(e.target.value)}
                spellCheck={false}
                placeholder={"*.tmp\nprivate/\n"}
                style={{ width: "100%", resize: "vertical" }}
                aria-label="Extra gitignore patterns"
              />
              <button
                type="button"
                className="btn"
                style={{ marginTop: "0.55rem" }}
                onClick={() => void saveIgnores()}
              >
                Save ignore patterns
              </button>
            </section>
          </div>
        </details>

        {okMsg && <div className="sync-ok">{okMsg}</div>}
        {error && <div className="sync-error">{error}</div>}
      </div>
      {dialog}
    </div>
  );
}
