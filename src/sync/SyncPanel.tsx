import { listen } from "@tauri-apps/api/event";
import { save } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useState } from "react";
import {
  applyTheme,
  getAppConfig,
  setLaunchAgentReminders,
  setNotificationPrefs,
  setRunInBackground,
  setTheme,
} from "../app/config";
import { revealLabel, revealPath } from "../app/reveal";
import { isPermissionGranted } from "@tauri-apps/plugin-notification";
import { ensureNotificationPermission } from "../tasks/notifications";
import { useDialog } from "../ui/useDialog";
import { getVaultPath } from "../vault/api";
import {
  DEFAULT_NOTE_TEMPLATE,
  type AppTheme,
} from "../vault/types";
import type { AutoSyncStatus } from "./autoSync";
import {
  exportVaultZip,
  githubCreateRepo,
  githubGetStatus,
  githubLogout,
  githubSetClientId,
  githubSetRemote,
  githubStartDeviceLogin,
  githubSync,
  githubWaitDeviceLogin,
  type GitHubStatus,
  type SyncOutcome,
} from "./api";
import { isSyncConflictError, syncConflictGuidance } from "./conflict";

type Props = {
  onClose: () => void;
  autoSyncOnSave: boolean;
  onAutoSyncChange: (enabled: boolean) => void;
  autoSyncStatus: AutoSyncStatus;
  noteTemplate: string;
  onNoteTemplateChange: (template: string) => void;
  fontSize: number;
  tabWidth: number;
  saveDebounceMs: number;
  onEditorPrefsChange: (prefs: {
    fontSize: number;
    tabWidth: number;
    saveDebounceMs: number;
  }) => void | Promise<void>;
};

export function SyncPanel({
  onClose,
  autoSyncOnSave,
  onAutoSyncChange,
  autoSyncStatus,
  noteTemplate,
  onNoteTemplateChange,
  fontSize,
  tabWidth,
  saveDebounceMs,
  onEditorPrefsChange,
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
  const [templateDraft, setTemplateDraft] = useState(noteTemplate);
  const [runInBackground, setRunInBackgroundState] = useState(true);
  const [launchAgentReminders, setLaunchAgentRemindersState] = useState(false);
  const [isMacos, setIsMacos] = useState(false);
  const [pollMinutes, setPollMinutes] = useState(3);
  const [quietStart, setQuietStart] = useState("");
  const [quietEnd, setQuietEnd] = useState("");
  const [notifGranted, setNotifGranted] = useState<boolean | null>(null);
  const [theme, setThemeState] = useState<AppTheme>("dark");
  const [fontDraft, setFontDraft] = useState(String(fontSize));
  const [tabDraft, setTabDraft] = useState(String(tabWidth));
  const [debounceDraft, setDebounceDraft] = useState(String(saveDebounceMs));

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
    setIsMacos(document.documentElement.dataset.os === "macos");
    void getAppConfig()
      .then((c) => {
        setRunInBackgroundState(c.runInBackground);
        setLaunchAgentRemindersState(c.launchAgentReminders === true);
        setPollMinutes(c.notificationPollMinutes || 3);
        setQuietStart(c.quietHoursStart ?? "");
        setQuietEnd(c.quietHoursEnd ?? "");
        setThemeState(c.theme);
        applyTheme(c.theme);
      })
      .catch(() => {});
    void isPermissionGranted()
      .then(setNotifGranted)
      .catch(() => setNotifGranted(false));
  }, []);

  useEffect(() => {
    setTemplateDraft(noteTemplate);
  }, [noteTemplate]);

  useEffect(() => {
    setFontDraft(String(fontSize));
    setTabDraft(String(tabWidth));
    setDebounceDraft(String(saveDebounceMs));
  }, [fontSize, tabWidth, saveDebounceMs]);

  const changeTheme = async (next: AppTheme) => {
    setThemeState(next);
    applyTheme(next);
    try {
      await setTheme(next);
      setOkMsg(`Theme: ${next}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const saveEditorPrefs = async () => {
    setError(null);
    try {
      await onEditorPrefsChange({
        fontSize: Number(fontDraft),
        tabWidth: Number(tabDraft),
        saveDebounceMs: Number(debounceDraft),
      });
      setOkMsg("Editor prefs saved");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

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

  const exportZip = async () => {
    setError(null);
    setOkMsg(null);
    const vaultHint = status?.vaultName || "vault";
    const dest = await save({
      title: "Export vault zip",
      defaultPath: `${vaultHint}.zip`,
      filters: [{ name: "Zip archive", extensions: ["zip"] }],
    });
    if (!dest) return;
    setBusy(true);
    try {
      const path = await exportVaultZip(dest);
      setOkMsg(`Exported vault to ${path}`);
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
          {syncOutcome && (
            <div className="sync-outcome" role="status">
              <span className="sync-outcome-label">Last sync</span>
              <span className="sync-outcome-summary mono">
                {syncOutcome.message}
              </span>
            </div>
          )}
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
          <div className="insight-chart-title">Export</div>
          <p className="sync-help muted">
            Portable zip of notes and media. Skips `.git`, `.takemenote`, and
            common junk folders.
          </p>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void exportZip()}
          >
            Export vault zip…
          </button>
        </section>

        <section className="sync-card">
          <div className="insight-chart-title">Appearance</div>
          <p className="sync-help muted">
            Theme is app-wide. Editor font, tab width, and save debounce are
            per vault.
          </p>
          <div className="sync-row">
            <button
              type="button"
              className={`btn ${theme === "dark" ? "btn-primary" : ""}`}
              onClick={() => void changeTheme("dark")}
            >
              Dark
            </button>
            <button
              type="button"
              className={`btn ${theme === "light" ? "btn-primary" : ""}`}
              onClick={() => void changeTheme("light")}
            >
              Light
            </button>
          </div>
          <div className="sync-row" style={{ marginTop: "0.65rem" }}>
            <label className="meta-field" style={{ flex: 1 }}>
              <span className="meta-label">Font size</span>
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
            <label className="meta-field" style={{ flex: 1 }}>
              <span className="meta-label">Tab width</span>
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
            <label className="meta-field" style={{ flex: 1 }}>
              <span className="meta-label">Save debounce (ms)</span>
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
            className="btn"
            style={{ marginTop: "0.55rem" }}
            onClick={() => void saveEditorPrefs()}
          >
            Save editor prefs
          </button>
        </section>

        <section className="sync-card">
          <div className="insight-chart-title">New note template</div>
          <p className="sync-help muted">
            Starter content for new notes. Use{" "}
            <span className="mono">{"{{title}}"}</span> for the note name.
            Clearing and saving restores the default.
          </p>
          <textarea
            className="field mono"
            rows={6}
            value={templateDraft}
            onChange={(e) => setTemplateDraft(e.target.value)}
            spellCheck={false}
            placeholder={DEFAULT_NOTE_TEMPLATE}
            style={{ width: "100%", resize: "vertical" }}
          />
          <div className="sync-row" style={{ marginTop: "0.55rem" }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                onNoteTemplateChange(templateDraft);
                setOkMsg("Note template saved");
              }}
            >
              Save template
            </button>
          </div>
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
          {isMacos && (
            <>
              <p className="sync-help muted" style={{ marginTop: "0.85rem" }}>
                Installs a macOS LaunchAgent that checks recent vaults every 15
                minutes for overdue / due-soon tasks after you fully Quit. Uses
                the same due markers as in-app reminders (
                <span className="mono">@due(YYYY-MM-DD)</span>).
              </p>
              <label className="sync-check">
                <input
                  type="checkbox"
                  checked={launchAgentReminders}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    setLaunchAgentRemindersState(enabled);
                    void setLaunchAgentReminders(enabled)
                      .then(() =>
                        setOkMsg(
                          enabled
                            ? "LaunchAgent reminders on"
                            : "LaunchAgent reminders off",
                        ),
                      )
                      .catch((err) => {
                        setLaunchAgentRemindersState(!enabled);
                        setError(
                          err instanceof Error ? err.message : String(err),
                        );
                      });
                  }}
                />
                Reminders after Quit (LaunchAgent)
              </label>
            </>
          )}

          <p className="sync-help muted" style={{ marginTop: "0.85rem" }}>
            In-app reminder polling while the window or tray is running. Quiet
            hours use local time (<span className="mono">HH:MM</span>); leave
            blank to disable.
          </p>
          {notifGranted === false && (
            <div className="sync-row" style={{ marginBottom: "0.55rem" }}>
              <span className="muted" style={{ fontSize: "0.8rem" }}>
                Notifications are off for this app.
              </span>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void ensureNotificationPermission().then((ok) => {
                    setNotifGranted(ok);
                    setOkMsg(
                      ok
                        ? "Notification permission granted"
                        : "Permission still denied",
                    );
                  });
                }}
              >
                Enable notifications
              </button>
            </div>
          )}
          <label className="meta-field" style={{ display: "block" }}>
            <span className="meta-label">Poll every (minutes)</span>
            <input
              className="field"
              type="number"
              min={1}
              max={120}
              value={pollMinutes}
              onChange={(e) => setPollMinutes(Number(e.target.value) || 1)}
            />
          </label>
          <div className="sync-row" style={{ marginTop: "0.45rem" }}>
            <label className="meta-field" style={{ flex: 1 }}>
              <span className="meta-label">Quiet start</span>
              <input
                className="field"
                placeholder="22:00"
                value={quietStart}
                onChange={(e) => setQuietStart(e.target.value)}
                spellCheck={false}
              />
            </label>
            <label className="meta-field" style={{ flex: 1 }}>
              <span className="meta-label">Quiet end</span>
              <input
                className="field"
                placeholder="08:00"
                value={quietEnd}
                onChange={(e) => setQuietEnd(e.target.value)}
                spellCheck={false}
              />
            </label>
          </div>
          <div className="sync-row" style={{ marginTop: "0.55rem" }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                void setNotificationPrefs({
                  pollMinutes: Math.max(1, pollMinutes),
                  quietHoursStart: quietStart.trim() || null,
                  quietHoursEnd: quietEnd.trim() || null,
                })
                  .then(() => setOkMsg("Notification prefs saved"))
                  .catch((err) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            >
              Save notification prefs
            </button>
          </div>
        </section>

        {okMsg && <div className="sync-ok">{okMsg}</div>}
        {error && <div className="sync-error">{error}</div>}
      </div>
      {dialog}
    </div>
  );
}
