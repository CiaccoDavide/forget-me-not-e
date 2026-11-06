import { save } from "@tauri-apps/plugin-dialog";
import { isPermissionGranted } from "@tauri-apps/plugin-notification";
import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { exportVaultZip } from "../sync/api";
import { ensureNotificationPermission } from "../tasks/notifications";
import { IconBtn } from "../ui/IconBtn";
import {
  DEFAULT_NOTE_TEMPLATE,
  type AppTheme,
} from "../vault/types";
import {
  ensureWhisperModel,
  onWhisperModelProgress,
} from "../dictation/api";
import {
  applyTheme,
  getAppConfig,
  listFocusSessions,
  setFocusSessionLog,
  setLaunchAgentReminders,
  setNotificationPrefs,
  setRunInBackground,
  setSttLanguage,
  setTheme,
  type FocusSessionEntry,
  type SttLanguage,
} from "./config";

type Props = {
  onClose: () => void;
  noteTemplate: string;
  onNoteTemplateChange: (template: string) => void;
  gitUserName: string;
  gitUserEmail: string;
  onGitIdentityChange: (name: string, email: string) => void | Promise<void>;
  fontSize: number;
  tabWidth: number;
  saveDebounceMs: number;
  onEditorPrefsChange: (prefs: {
    fontSize: number;
    tabWidth: number;
    saveDebounceMs: number;
  }) => void | Promise<void>;
  onOpenNote?: (path: string) => void;
};

export function SettingsPanel({
  onClose,
  noteTemplate,
  onNoteTemplateChange,
  gitUserName,
  gitUserEmail,
  onGitIdentityChange,
  fontSize,
  tabWidth,
  saveDebounceMs,
  onEditorPrefsChange,
  onOpenNote,
}: Props) {
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);
  const [templateDraft, setTemplateDraft] = useState(noteTemplate);
  const [gitNameDraft, setGitNameDraft] = useState(gitUserName);
  const [gitEmailDraft, setGitEmailDraft] = useState(gitUserEmail);
  const [sessions, setSessions] = useState<FocusSessionEntry[]>([]);
  const [runInBackground, setRunInBackgroundState] = useState(true);
  const [launchAgentReminders, setLaunchAgentRemindersState] = useState(false);
  const [pollMinutes, setPollMinutes] = useState(3);
  const [quietStart, setQuietStart] = useState("");
  const [quietEnd, setQuietEnd] = useState("");
  const [notifGranted, setNotifGranted] = useState<boolean | null>(null);
  const [theme, setThemeState] = useState<AppTheme>("dark");
  const [sttLanguage, setSttLanguageState] = useState<SttLanguage>("en");
  const [sttBusy, setSttBusy] = useState(false);
  const [sttProgress, setSttProgress] = useState<string | null>(null);
  const [focusSessionLog, setFocusSessionLogState] = useState(true);
  const [exportBusy, setExportBusy] = useState(false);
  const [fontDraft, setFontDraft] = useState(String(fontSize));
  const [tabDraft, setTabDraft] = useState(String(tabWidth));
  const [debounceDraft, setDebounceDraft] = useState(String(saveDebounceMs));

  useEffect(() => {
    void getAppConfig()
      .then((c) => {
        setRunInBackgroundState(c.runInBackground);
        setLaunchAgentRemindersState(c.launchAgentReminders === true);
        setPollMinutes(c.notificationPollMinutes || 3);
        setQuietStart(c.quietHoursStart ?? "");
        setQuietEnd(c.quietHoursEnd ?? "");
        setThemeState(c.theme);
        setSttLanguageState(c.sttLanguage);
        setFocusSessionLogState(c.focusSessionLog !== false);
        applyTheme(c.theme);
      })
      .catch(() => {});
    void isPermissionGranted()
      .then(setNotifGranted)
      .catch(() => setNotifGranted(false));
    void listFocusSessions(40)
      .then(setSessions)
      .catch(() => setSessions([]));
  }, []);

  useEffect(() => {
    let stop: (() => void) | undefined;
    void onWhisperModelProgress((msg) => setSttProgress(msg)).then((fn) => {
      stop = fn;
    });
    return () => stop?.();
  }, []);

  useEffect(() => {
    setTemplateDraft(noteTemplate);
  }, [noteTemplate]);

  useEffect(() => {
    setGitNameDraft(gitUserName);
    setGitEmailDraft(gitUserEmail);
  }, [gitUserName, gitUserEmail]);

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

  const changeSttLanguage = async (next: SttLanguage) => {
    setError(null);
    setSttBusy(true);
    setSttProgress(null);
    setSttLanguageState(next);
    try {
      await setSttLanguage(next);
      const status = await ensureWhisperModel();
      const label =
        next === "it" ? "Italian" : next === "auto" ? "Auto" : "English";
      setOkMsg(
        status.ready
          ? `Dictation language: ${label} (${status.modelName})`
          : `Dictation language: ${label} — model not ready`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSttBusy(false);
      setSttProgress(null);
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

  return (
    <div className="editor-pane sync-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">Settings</div>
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
          <div className="insight-chart-title">Appearance</div>
          <p className="sync-help muted">Theme is app-wide.</p>
          <div className="sync-row">
            <button
              type="button"
              className={`btn ${theme === "dark" ? "btn-primary" : ""}`}
              aria-pressed={theme === "dark"}
              onClick={() => void changeTheme("dark")}
            >
              Dark
            </button>
            <button
              type="button"
              className={`btn ${theme === "light" ? "btn-primary" : ""}`}
              aria-pressed={theme === "light"}
              onClick={() => void changeTheme("light")}
            >
              Light
            </button>
          </div>
        </section>

        <section className="sync-card">
          <div className="insight-chart-title">On-device dictation</div>
          <p className="sync-help muted">
            Whisper language for Dictate and audio transcribe. English uses the
            smaller English-only model; Italian / Auto download the multilingual
            base model (~142 MB) on first use. System dictation still follows
            the OS.
          </p>
          <div className="sync-row">
            {(
              [
                ["en", "English"],
                ["it", "Italian"],
                ["auto", "Auto"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`btn ${sttLanguage === value ? "btn-primary" : ""}`}
                aria-pressed={sttLanguage === value}
                disabled={sttBusy}
                onClick={() => void changeSttLanguage(value)}
              >
                {label}
              </button>
            ))}
          </div>
          {sttProgress && (
            <p className="sync-help muted" style={{ marginTop: "0.5rem" }}>
              {sttProgress}
            </p>
          )}
        </section>

        <section className="sync-card">
          <div className="insight-chart-title">Editor</div>
          <p className="sync-help muted">
            Font size, tab width, and save debounce are per vault.
          </p>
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
          <div className="insight-chart-title">Background</div>
          <p className="sync-help muted">
            Tray mode keeps reminders alive when the window is closed. Quit from
            the tray to exit fully.
          </p>
          <label className="sync-check">
            <input
              type="checkbox"
              checked={runInBackground}
              onChange={(e) => {
                const enabled = e.target.checked;
                setRunInBackgroundState(enabled);
                void setRunInBackground(enabled)
                  .then(() =>
                    setOkMsg(enabled ? "Tray mode on" : "Tray mode off"),
                  )
                  .catch((err) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  );
              }}
            />
            Keep running in menu bar when closed
          </label>
          <p className="sync-help muted" style={{ marginTop: "0.85rem" }}>
            After a full Quit, an OS scheduler runs the app every 15 minutes
            (LaunchAgent / Task Scheduler / systemd user timer) to notify on
            alarms and overdue / due-soon tasks in recent vaults (
            <span className="mono">@due(…)</span>). Focus timers are not
            included.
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
                        ? "Reminders after Quit on"
                        : "Reminders after Quit off",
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
            Reminders after Quit
          </label>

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

          <label className="sync-check" style={{ marginTop: "0.85rem" }}>
            <input
              type="checkbox"
              checked={focusSessionLog}
              onChange={(e) => {
                const enabled = e.target.checked;
                setFocusSessionLogState(enabled);
                void setFocusSessionLog(enabled)
                  .then(() =>
                    setOkMsg(
                      enabled
                        ? "Focus session log on"
                        : "Focus session log off",
                    ),
                  )
                  .catch((err) => {
                    setFocusSessionLogState(!enabled);
                    setError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
              }}
            />
            Log focus sessions to{" "}
            <span className="mono">.forgetmenote/sessions.jsonl</span>
          </label>
          {sessions.length > 0 && (
            <div className="session-log-panel">
              <div className="insight-chart-title" style={{ marginTop: "0.85rem" }}>
                Recent sessions
                <span className="muted" style={{ marginLeft: "0.5rem" }}>
                  {sessions.reduce((n, s) => n + s.minutes, 0)} min total
                </span>
              </div>
              <ul className="session-log-list">
                {[...sessions].reverse().map((s, i) => (
                  <li key={`${s.ts}:${i}`} className="session-log-item">
                    <span className="mono muted">{s.ts.slice(0, 16)}</span>
                    <span>
                      {s.mode} · {s.minutes}m
                    </span>
                    {s.notePath ? (
                      onOpenNote ? (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ padding: "0.1rem 0.35rem", fontSize: "0.75rem" }}
                          onClick={() => onOpenNote(s.notePath!)}
                        >
                          {s.notePath}
                        </button>
                      ) : (
                        <span className="mono muted">{s.notePath}</span>
                      )
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <details className="details-block">
          <summary>Vault &amp; template</summary>
          <div className="details-block-body">
            <section>
              <div className="insight-chart-title">New note template</div>
              <p className="sync-help muted">
                Use <span className="mono">{"{{title}}"}</span> for the note
                name. Clearing and saving restores the default.
              </p>
              <textarea
                className="field mono"
                rows={5}
                value={templateDraft}
                onChange={(e) => setTemplateDraft(e.target.value)}
                spellCheck={false}
                placeholder={DEFAULT_NOTE_TEMPLATE}
                style={{ width: "100%", resize: "vertical" }}
                aria-label="Note template"
              />
              <button
                type="button"
                className="btn"
                style={{ marginTop: "0.55rem" }}
                onClick={() => {
                  onNoteTemplateChange(templateDraft);
                  setOkMsg("Note template saved");
                }}
              >
                Save template
              </button>
            </section>
            <section>
              <div className="insight-chart-title">Git author</div>
              <p className="sync-help muted">
                Used for vault sync commits (local repo config). Leave blank for
                the app default.
              </p>
              <label className="field-label" htmlFor="git-user-name">
                Name
              </label>
              <input
                id="git-user-name"
                className="field"
                value={gitNameDraft}
                onChange={(e) => setGitNameDraft(e.target.value)}
                placeholder="Forget me not(e)"
                aria-label="Git user name"
              />
              <label className="field-label" htmlFor="git-user-email">
                Email
              </label>
              <input
                id="git-user-email"
                className="field"
                value={gitEmailDraft}
                onChange={(e) => setGitEmailDraft(e.target.value)}
                placeholder="forget-me-note@local"
                aria-label="Git user email"
              />
              <button
                type="button"
                className="btn"
                style={{ marginTop: "0.55rem" }}
                onClick={() => {
                  void onGitIdentityChange(gitNameDraft, gitEmailDraft);
                  setOkMsg("Git author saved");
                }}
              >
                Save git author
              </button>
            </section>
            <section>
              <div className="insight-chart-title">Export</div>
              <p className="sync-help muted">
                Zip of notes and media (skips{" "}
                <span className="mono">.git</span> /{" "}
                <span className="mono">.forgetmenote</span>).
              </p>
              <button
                type="button"
                className="btn"
                disabled={exportBusy}
                onClick={() => {
                  void (async () => {
                    setError(null);
                    setOkMsg(null);
                    const dest = await save({
                      title: "Export vault zip",
                      defaultPath: "vault.zip",
                      filters: [{ name: "Zip archive", extensions: ["zip"] }],
                    });
                    if (!dest) return;
                    setExportBusy(true);
                    try {
                      const path = await exportVaultZip(dest);
                      setOkMsg(`Exported vault to ${path}`);
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : String(err),
                      );
                    } finally {
                      setExportBusy(false);
                    }
                  })();
                }}
              >
                Export vault zip…
              </button>
            </section>
          </div>
        </details>

        {okMsg && <div className="sync-ok">{okMsg}</div>}
        {error && <div className="sync-error">{error}</div>}
      </div>
    </div>
  );
}
