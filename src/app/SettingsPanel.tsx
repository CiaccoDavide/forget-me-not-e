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
  applyTheme,
  getAppConfig,
  setFocusSessionLog,
  setLaunchAgentReminders,
  setNotificationPrefs,
  setRunInBackground,
  setTheme,
} from "./config";

type Props = {
  onClose: () => void;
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

export function SettingsPanel({
  onClose,
  noteTemplate,
  onNoteTemplateChange,
  fontSize,
  tabWidth,
  saveDebounceMs,
  onEditorPrefsChange,
}: Props) {
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);
  const [templateDraft, setTemplateDraft] = useState(noteTemplate);
  const [runInBackground, setRunInBackgroundState] = useState(true);
  const [launchAgentReminders, setLaunchAgentRemindersState] = useState(false);
  const [isMacos, setIsMacos] = useState(false);
  const [pollMinutes, setPollMinutes] = useState(3);
  const [quietStart, setQuietStart] = useState("");
  const [quietEnd, setQuietEnd] = useState("");
  const [notifGranted, setNotifGranted] = useState<boolean | null>(null);
  const [theme, setThemeState] = useState<AppTheme>("dark");
  const [focusSessionLog, setFocusSessionLogState] = useState(true);
  const [exportBusy, setExportBusy] = useState(false);
  const [fontDraft, setFontDraft] = useState(String(fontSize));
  const [tabDraft, setTabDraft] = useState(String(tabWidth));
  const [debounceDraft, setDebounceDraft] = useState(String(saveDebounceMs));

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
        setFocusSessionLogState(c.focusSessionLog !== false);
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
          <p className="sync-help muted">
            Theme is app-wide. Editor font, tab width, and save debounce are
            per vault.
          </p>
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
