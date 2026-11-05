import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useState } from "react";
import { getAppConfig, setRunInBackground } from "../app/config";
import type { AutoSyncStatus } from "./autoSync";
import {
  githubCreateRepo,
  githubGetStatus,
  githubLogout,
  githubSetClientId,
  githubSetRemote,
  githubStartDeviceLogin,
  githubSync,
  githubWaitDeviceLogin,
  type GitHubStatus,
} from "./api";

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
  const [runInBackground, setRunInBackgroundState] = useState(true);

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
    void getAppConfig()
      .then((c) => setRunInBackgroundState(c.runInBackground))
      .catch(() => {});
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
        repoName.trim() || "take-me-note",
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

  const syncNow = async () => {
    setError(null);
    setOkMsg(null);
    setProgress([]);
    setBusy(true);
    try {
      const result = await githubSync();
      await refresh();
      setOkMsg(result.message || "Synced");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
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
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Back to notes
          </button>
        </div>
      </div>

      <div className="sync-body">
        <section className="sync-card">
          <div className="insight-chart-title">OAuth Client ID</div>
          <p className="sync-help muted">
            Create a GitHub OAuth App with Device Flow enabled, then paste the
            Client ID here. Git must be installed on your PATH.
          </p>
          <div className="sync-row">
            <input
              className="field"
              value={clientIdDraft}
              onChange={(e) => setClientIdDraft(e.target.value)}
              placeholder="Ov23…"
              spellCheck={false}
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

        <section className="sync-card">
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

        <section className="sync-card">
          <div className="insight-chart-title">Remote</div>
          <div className="sync-meta muted mono">
            {status?.isRepo ? "git repo ready" : "will init on first sync/link"}
            {status?.branch ? ` · ${status.branch}` : ""}
            {status?.dirty ? " · dirty" : ""}
          </div>
          <div className="sync-row">
            <input
              className="field"
              value={remoteDraft}
              onChange={(e) => setRemoteDraft(e.target.value)}
              placeholder="https://github.com/you/vault.git"
              spellCheck={false}
              disabled={!status?.loggedIn}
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

        <section className="sync-card">
          <div className="insight-chart-title">Sync</div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !status?.loggedIn}
            onClick={() => void syncNow()}
          >
            {busy ? "Working…" : "Sync now"}
          </button>
          {progress.length > 0 && (
            <div className="sync-log mono">
              {progress.map((line, i) => (
                <div key={`${i}-${line}`}>{line}</div>
              ))}
            </div>
          )}
          <p className="sync-help muted" style={{ marginTop: "0.75rem" }}>
            After each note save, wait ~3s of idle typing then pull / commit /
            push. Requires sign-in and a remote.
          </p>
          <label className="sync-check">
            <input
              type="checkbox"
              checked={autoSyncOnSave}
              onChange={(e) => onAutoSyncChange(e.target.checked)}
            />
            Auto-sync after saves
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

        <section className="sync-card">
          <div className="insight-chart-title">Background</div>
          <p className="sync-help muted">
            When enabled, closing the window keeps the app in the menu bar so
            due-task reminders can still fire. Quit from the tray icon to fully
            exit.
          </p>
          <label className="sync-check">
            <input
              type="checkbox"
              checked={runInBackground}
              onChange={(e) => {
                const enabled = e.target.checked;
                setRunInBackgroundState(enabled);
                void setRunInBackground(enabled)
                  .then(() => setOkMsg(enabled ? "Tray mode on" : "Tray mode off"))
                  .catch((err) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            />
            Keep running in menu bar when closed
          </label>
        </section>

        {okMsg && <div className="sync-ok">{okMsg}</div>}
        {error && <div className="sync-error">{error}</div>}
      </div>
    </div>
  );
}
